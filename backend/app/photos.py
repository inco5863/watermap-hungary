"""Photo files. The original stays exactly as it was sent; people see a smaller copy without hidden data such as GPS or device."""
import hashlib
import os
import tempfile
import warnings
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

from .db import UserError

TYPES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
MAX_BYTES, MAX_PIXELS = 20_000_000, 110_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
warnings.simplefilter("error", Image.DecompressionBombWarning)


def directory() -> Path:
    return Path(os.environ.get("PHOTO_DIR", "photos"))


def original(sha: str) -> Path:
    return directory() / sha[:2] / sha


def public_copy(sha: str) -> Path:
    return original(sha).with_suffix(".jpg")


def _write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def save(data: bytes) -> tuple[str, str]:
    """Stores a photo and returns its type and sha256. The file's own bytes decide its type, not what the browser claims."""
    if len(data) > MAX_BYTES:
        raise UserError("Egy kép legfeljebb 20 MB lehet.", 413)
    try:
        image = Image.open(BytesIO(data), formats=list(TYPES))
        kind = TYPES[image.format]
        image.draft("RGB", (1600, 1600))  # lets the JPEG decoder skip detail that is not needed
        image = ImageOps.exif_transpose(image)
        image.thumbnail((1600, 1600))
        out = BytesIO()
        image.convert("RGB").save(out, "JPEG", quality=82, comment=b"")  # Pillow would otherwise copy the comment of the original
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise UserError("Ez a kép nem olvasható. JPEG, PNG vagy WebP kép tölthető fel.") from None
    sha = hashlib.sha256(data).hexdigest()
    _write(original(sha), data)
    _write(public_copy(sha), out.getvalue())
    return kind, sha


def delete(sha: str) -> None:
    original(sha).unlink(missing_ok=True)
    public_copy(sha).unlink(missing_ok=True)

'use client';
import { useConfig } from '@/lib/api';
import { Notice } from './ui';

export function Controller() {
  const { data } = useConfig();
  if (!data) return null;
  const { name, contact } = data.controller;
  return name && contact ? <p><strong>Adatkezelő:</strong> {name}<br /><strong>Elérhetőség:</strong> {contact}</p>
    : <Notice>Ez a szöveg tervezet. Az adatkezelő neve és elérhetősége még nincs beállítva, ezért az oldal éles használatra nem kész.</Notice>;
}

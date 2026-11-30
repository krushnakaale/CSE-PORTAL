import { THEMES } from '../types';

export interface ThemeMeta {
  name: (typeof THEMES)[number];
  primary: string;
  secondary: string;
  bg: string;
  styleNote: string;
}

export const BUILTIN_THEMES: ThemeMeta[] = [
  {
    name: 'Academic Blue',
    primary: '#2563EB',
    secondary: '#0F172A',
    bg: '#F1F5F9',
    styleNote: 'Professional academic identity',
  },
  {
    name: 'Noir Minimal',
    primary: '#52525B',
    secondary: '#18181B',
    bg: '#F4F4F5',
    styleNote: 'Premium monochrome minimalism',
  },
  {
    name: 'Emerald Tech',
    primary: '#047857',
    secondary: '#064E3B',
    bg: '#ECFDF5',
    styleNote: 'Modern technical identity',
  },
  {
    name: 'Royal Indigo',
    primary: '#4F46E5',
    secondary: '#312E81',
    bg: '#EEF2FF',
    styleNote: 'Contemporary academic design',
  },
  {
    name: 'Modern Slate',
    primary: '#475569',
    secondary: '#1E293B',
    bg: '#F1F5F9',
    styleNote: 'Neutral enterprise appearance',
  },
  {
    name: 'Academic Maroon',
    primary: '#9F1239',
    secondary: '#4C0519',
    bg: '#FFF1F2',
    styleNote: 'Traditional academic elegance',
  },
];

/// <reference types="vite/client" />
import type { MianjingAPI } from '../shared/types';

declare global {
  interface Window {
    mianjingAPI: MianjingAPI;
  }
}

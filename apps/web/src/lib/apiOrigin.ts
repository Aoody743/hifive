// Keep local development and same-origin deployments on their current host.
export const apiOrigin = (import.meta.env?.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

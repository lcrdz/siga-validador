import { describe, it, expect, vi } from 'vitest';
import { navigateInApp } from '../../src/infra/siga/front-navigation.js';

describe('navigateInApp', () => {
  it('changes the address and tells the router, without reloading', () => {
    const seen = vi.fn(() => location.pathname + location.search);
    window.addEventListener('popstate', seen, { once: true });
    navigateInApp('/ver/ver002/ver00203/1033160?visualizacao=false');
    expect(seen).toHaveReturnedWith('/ver/ver002/ver00203/1033160?visualizacao=false');
  });
});

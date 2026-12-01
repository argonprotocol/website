import { beforeEach, describe, expect, it, vi } from 'vitest';

const boot = vi.hoisted(() => ({
  mount: vi.fn(),
  use: vi.fn(),
  createApp: vi.fn(),
  createSSRApp: vi.fn(),
  matched: [] as { path: string }[],
}));

vi.mock('vue', () => ({ createApp: boot.createApp, createSSRApp: boot.createSSRApp }));
vi.mock('pinia', () => ({ createPinia: vi.fn() }));
vi.mock('./App.vue', () => ({ default: {} }));
vi.mock('./router', () => ({
  default: {
    isReady: () => Promise.resolve(),
    currentRoute: { value: {
      get matched() {
        return boot.matched;
      },
    } },
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  boot.matched = [];
  boot.createApp.mockReturnValue({ use: boot.use, mount: boot.mount });
  boot.createSSRApp.mockReturnValue({ use: boot.use, mount: boot.mount });
});

async function openSnapshot(notFound: boolean) {
  document.body.innerHTML = `<div id="app" data-prerendered><h1>Initial HTML</h1></div>
    <script id="page-snapshot" type="application/json">${JSON.stringify({ notFound })}</script>`;
  await import('./main');
  await Promise.resolve();
}

describe('static page bootstrapping', () => {
  it('hydrates generated public page HTML', async () => {
    await openSnapshot(false);
    expect(boot.createSSRApp).toHaveBeenCalledOnce();
    expect(boot.mount).toHaveBeenCalledWith('#app');
  });

  it('keeps the static 404 visible for an unknown document URL', async () => {
    boot.matched = [{ path: '/docs/:id?/:subId?' }];
    await openSnapshot(true);
    expect(boot.mount).not.toHaveBeenCalled();
    expect(document.querySelector('h1')?.textContent).toBe('Initial HTML');
  });

  it('starts the private invite interface without hydrating the 404 markup', async () => {
    boot.matched = [{ path: '/invite/:inviteEnvelope' }];
    await openSnapshot(true);
    expect(boot.createApp).toHaveBeenCalledOnce();
    expect(boot.createSSRApp).not.toHaveBeenCalled();
    expect(boot.mount).toHaveBeenCalledWith('#app');
  });
});

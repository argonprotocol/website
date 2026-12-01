/// <reference types="vite/client" />

declare module 'virtual:bundled-data/mainnet' {
  const snapshot: typeof import('./public/data/argonBasics.mainnet.json');
  export default snapshot;
}

declare module 'virtual:bundled-data/testnet' {
  const snapshot: typeof import('./public/data/argonBasics.testnet.json');
  export default snapshot;
}

declare module 'virtual:bundled-data/updates' {
  const snapshot: typeof import('./public/data/updates.json');
  export default snapshot;
}

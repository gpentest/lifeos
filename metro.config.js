// Configuration Metro : nécessaire pour expo-sqlite sur le web (WebAssembly + en-têtes d'isolation).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite web charge wa-sqlite.wasm comme un asset
config.resolver.assetExts.push('wasm');

// SharedArrayBuffer (utilisé par expo-sqlite web) exige l'isolation cross-origin
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

module.exports = config;

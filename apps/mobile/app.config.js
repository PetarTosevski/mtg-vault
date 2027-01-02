// The development build (eas.json sets APP_VARIANT) is its own app on the phone: another name,
// package and link scheme, so it installs beside the normal one instead of replacing it.
// Everything else comes from app.json.
module.exports = ({ config }) =>
  process.env.APP_VARIANT === "development"
    ? {
        ...config,
        name: `${config.name} (dev)`,
        scheme: `${config.scheme}-dev`,
        android: { ...config.android, package: `${config.android.package}.dev` },
      }
    : config;

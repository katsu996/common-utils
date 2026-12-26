const defaults = {
  config: null,
  overwrite: false,
  skipInstall: false,
  dryRun: false,
};

const globalOptions = { ...defaults };

function resetGlobalOptions() {
  Object.assign(globalOptions, defaults);
}

function setGlobalOptions(options) {
  if (options.config !== undefined) globalOptions.config = options.config;
  if (options.overwrite !== undefined) globalOptions.overwrite = options.overwrite;
  if (options.skipInstall !== undefined) globalOptions.skipInstall = options.skipInstall;
  if (options.dryRun !== undefined) globalOptions.dryRun = options.dryRun;
}

module.exports = { globalOptions, setGlobalOptions, resetGlobalOptions };

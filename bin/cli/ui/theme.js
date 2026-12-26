const pc = require("picocolors");

const theme = {
  success: pc.green,
  error: pc.red,
  warning: pc.yellow,
  muted: pc.gray,
  highlight: pc.cyan,
  path: pc.cyan,
  command: pc.cyan,
  title: (text) => pc.inverse(` ${text} `),
};

module.exports = { theme };

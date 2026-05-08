let _counter = 0;

function makeItem(level, message) {
  return { id: `${level}-${++_counter}`, level, message, hidden: false };
}

module.exports = {
  error:      (msg) => makeItem('Error', msg),
  warning:    (msg) => makeItem('Warning', msg),
  suspicious: (msg) => makeItem('Suspicious', msg),
  info:       (msg) => makeItem('Info', msg),
};

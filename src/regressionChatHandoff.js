const CHAT_MODE = "Aro";

function createRegressionChatHandoff(vscode) {
  return async function openRegressionChat({ query, callback, onHandoff }) {
    if (typeof query !== "string" || !query.trim()) {
      throw new TypeError("A regression Chat query is required.");
    }
    if (!callback || typeof callback.then !== "function") {
      throw new TypeError("A regression completion callback promise is required.");
    }
    await vscode.commands.executeCommand("workbench.action.chat.newChat");
    await vscode.commands.executeCommand("workbench.action.chat.open", {
      mode: CHAT_MODE,
      query,
      isPartialQuery: false,
    });
    onHandoff?.();
    return callback;
  };
}

module.exports = { CHAT_MODE, createRegressionChatHandoff };

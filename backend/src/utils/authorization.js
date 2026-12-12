export function isAuthorizedUsername(username, accounts = [process.env.CHAT_USER_1, process.env.CHAT_USER_2]) {
  return Boolean(username && accounts.filter(Boolean).includes(username));
}

export function peerUsername(username, accounts = [process.env.CHAT_USER_1, process.env.CHAT_USER_2]) {
  const [first, second] = accounts;
  if (username === first) return second;
  if (username === second) return first;
  return null;
}

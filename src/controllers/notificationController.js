import notificationService from "../services/notificationService.js";

async function list(req, res) {
  res.json(await notificationService.list(req.auth, req.query));
}

async function unreadCount(req, res) {
  res.json(await notificationService.unreadCount(req.auth));
}

async function markRead(req, res) {
  res.json(await notificationService.markRead(req.params.id, req.auth));
}

async function markAllRead(req, res) {
  res.json(await notificationService.markAllRead(req.auth));
}

export default { list, unreadCount, markRead, markAllRead };

'use strict';
function workspace(req, res, next) {
  res.set('Cache-Control', 'no-store');
  req.user = { username: '工作區' };
  next();
}
module.exports = { workspace };

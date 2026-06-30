const express = require('express');
const router  = express.Router();
const { isLoggedIn } = require('../middleware/auth');
const wl = require('../controllers/wishlistController');

router.get('/',                     isLoggedIn, wl.renderDashboard);
router.post('/create',              isLoggedIn, wl.createCollection);
router.post('/:id/add',             isLoggedIn, wl.addItem);
router.delete('/:id/item/:itemId',  isLoggedIn, wl.removeItem);
router.delete('/:id',               isLoggedIn, wl.deleteCollection);
router.put('/:id',                  isLoggedIn, wl.updateCollection);
router.post('/:id/share',           isLoggedIn, wl.shareCollection);
router.get('/shared/:token',        wl.viewShared);
router.get('/export/:id',           isLoggedIn, wl.exportCollection);

module.exports = router;

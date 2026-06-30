// ============================================================
// controllers/wishlistController.js — Wishlist Dashboard
// ============================================================
const Wishlist   = require('../models/Wishlist');
const SavedPlace = require('../models/SavedPlace');
const User       = require('../models/user');
const crypto     = require('crypto');
const { trackEvent } = require('../middleware/analyticsTracker');

exports.renderDashboard = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    const wishlists = await Wishlist.find({ userId: req.session.userId }).sort({ updatedAt: -1 }).lean();
    const savedPlaces = await SavedPlace.find({ userId: req.session.userId }).sort({ createdAt: -1 }).lean();
    res.render('wishlist/dashboard', {
      user, currentUser: req.session.userId, userRole: req.session.userRole, wishlists, savedPlaces,
    });
  } catch (err) { console.error(err); res.redirect('/home'); }
};

exports.createCollection = async (req, res) => {
  try {
    const { name, description, tags } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Name required.' });
    const wishlist = await Wishlist.create({
      userId: req.session.userId, name: name.trim(),
      description: (description || '').trim(),
      tags: tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : [],
    });
    trackEvent('wishlist_create', req.session.userId, { metadata: { name } });
    res.json({ success: true, wishlist });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

exports.addItem = async (req, res) => {
  try {
    const { itemType, itemId, itemName, image, state, stateId, city, cityId, description } = req.body;
    if (!itemType || !itemId || !itemName) return res.status(400).json({ error: 'Missing fields.' });
    const wishlist = await Wishlist.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!wishlist) return res.status(404).json({ error: 'Not found.' });
    if (wishlist.items.some(i => i.itemId === itemId)) return res.status(400).json({ error: 'Already exists.' });
    wishlist.items.push({ itemType, itemId, itemName, image, state, stateId, city, cityId, description });
    await wishlist.save();
    res.json({ success: true, itemCount: wishlist.items.length });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

exports.removeItem = async (req, res) => {
  try {
    const wishlist = await Wishlist.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!wishlist) return res.status(404).json({ error: 'Not found.' });
    wishlist.items = wishlist.items.filter(i => i._id.toString() !== req.params.itemId);
    await wishlist.save();
    res.json({ success: true, itemCount: wishlist.items.length });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

exports.deleteCollection = async (req, res) => {
  try {
    await Wishlist.findOneAndDelete({ _id: req.params.id, userId: req.session.userId });
    res.json({ success: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

exports.updateCollection = async (req, res) => {
  try {
    const { name, description, isPublic, tags } = req.body;
    const wl = await Wishlist.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!wl) return res.status(404).json({ error: 'Not found.' });
    if (name) wl.name = name.trim();
    if (description !== undefined) wl.description = description.trim();
    if (isPublic !== undefined) wl.isPublic = isPublic;
    if (tags) wl.tags = tags.split(',').map(t => t.trim()).filter(Boolean);
    await wl.save();
    res.json({ success: true, wishlist: wl });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

exports.shareCollection = async (req, res) => {
  try {
    const wl = await Wishlist.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!wl) return res.status(404).json({ error: 'Not found.' });
    wl.shareToken = crypto.randomBytes(16).toString('hex');
    wl.isPublic = true;
    await wl.save();
    res.json({ success: true, shareToken: wl.shareToken });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

exports.viewShared = async (req, res) => {
  try {
    const wishlist = await Wishlist.findOne({ shareToken: req.params.token }).lean();
    if (!wishlist) return res.status(404).send('Not found.');
    const owner = await User.findById(wishlist.userId).lean();
    const user = req.session.userId ? await User.findById(req.session.userId) : null;
    res.render('wishlist/shared', {
      user, currentUser: req.session.userId || null, userRole: req.session.userRole || null,
      wishlist, ownerName: owner ? owner.name : 'Traveler',
    });
  } catch (err) { console.error(err); res.redirect('/home'); }
};

exports.exportCollection = async (req, res) => {
  try {
    const wl = await Wishlist.findOne({ _id: req.params.id, userId: req.session.userId }).lean();
    if (!wl) return res.status(404).json({ error: 'Not found.' });
    res.setHeader('Content-Disposition', `attachment; filename="${wl.name.replace(/\s+/g, '_')}_wishlist.json"`);
    res.setHeader('Content-Type', 'application/json');
    res.json({ name: wl.name, description: wl.description, items: wl.items, exportedAt: new Date().toISOString() });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed.' }); }
};

#!/usr/bin/env node
/**
 * Promote a user to admin role.
 *
 * Usage:
 *   node scripts/make-admin.js <email>
 *   node scripts/make-admin.js --list                # list current admins
 *   node scripts/make-admin.js --demote <email>      # back to traveler
 *
 * Examples:
 *   node scripts/make-admin.js tanishqsinghal0001@gmail.com
 *   node scripts/make-admin.js --list
 */
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/user');

const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/TripQuest';

async function listAdmins() {
  const admins = await User.find({ role: 'admin' }).select('name email role').lean();
  if (!admins.length) {
    console.log('No admins found.');
    return;
  }
  console.log(`\n  Current admins (${admins.length}):`);
  admins.forEach(a => console.log(`    • ${a.email}  —  ${a.name || '(no name)'}`));
  console.log('');
}

async function setRole(email, role) {
  if (!email) {
    console.error('❌  Email required.');
    process.exit(1);
  }
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) {
    console.error(`❌  No user found with email: ${email}`);
    console.error('    The user must have signed up at least once before being promoted.');
    process.exit(1);
  }
  const oldRole = user.role;
  user.role = role;
  await user.save();
  console.log(`✅  ${email}  →  role: ${oldRole}  →  ${role}`);
}

(async () => {
  const args = process.argv.slice(2);

  try {
    await mongoose.connect(MONGO_URL);
    console.log('Connected to MongoDB.');

    if (args.includes('--list')) {
      await listAdmins();
    } else if (args[0] === '--demote') {
      await setRole(args[1], 'traveler');
    } else {
      await setRole(args[0], 'admin');
    }
  } catch (err) {
    console.error('Error:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();

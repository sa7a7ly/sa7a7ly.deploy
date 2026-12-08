// Create an admin account, or reset the password of an existing one.
// Usage (from the backend folder):
//   node scripts/createAdmin.js admin@sa7a7ly.com "New Password" "Admin Name"
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const User = require('../models/User');

async function main() {
  const [emailArg, password, name = 'Admin'] = process.argv.slice(2);
  const email = String(emailArg || '').trim().toLowerCase();
  if (!email || !password) {
    console.log('Usage: node scripts/createAdmin.js <email> <password> [name]');
    process.exit(1);
  }
  if (password.length < 6) {
    console.log('Password must be at least 6 characters.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to database "${mongoose.connection.name}"`);

  let user = await User.findOne({ email }).select('+passwordHash');
  if (user) {
    user.passwordHash = password; // hashed by the User model's pre-save hook
    user.role = 'ADMIN';
    await user.save();
    console.log(`Updated ${email}: role ADMIN, password reset.`);
  } else {
    user = await User.create({ name, email, passwordHash: password, role: 'ADMIN' });
    console.log(`Created admin ${email}.`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});

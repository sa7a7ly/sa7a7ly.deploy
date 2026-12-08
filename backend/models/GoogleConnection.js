const mongoose = require('mongoose');

// One Google account linked per sa7a7ly teacher, used for the Google Classroom import.
// The refresh token is stored encrypted (see services/googleClassroom.js).
const googleConnectionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    googleEmail: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
    },
    encryptedRefreshToken: {
      type: String,
      required: true,
      select: false,
    },
    scopes: [{ type: String }],
    connectedAt: {
      type: Date,
      default: Date.now,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'google_connections',
  }
);

module.exports = mongoose.model('GoogleConnection', googleConnectionSchema);

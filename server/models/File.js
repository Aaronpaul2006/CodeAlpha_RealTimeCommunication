const mongoose = require('mongoose');

const FileSchema = new mongoose.Schema(
  {
    filename: {
      type: String,
      required: true,
    },
    originalName: {
      type: String,
      required: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    roomId: {
      type: String,
      required: true,
    },
  },
  { 
    timestamps: { 
      createdAt: 'uploadedAt', 
      updatedAt: false 
    } 
  }
);

module.exports = mongoose.model('File', FileSchema);

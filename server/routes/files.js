const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const File = require('../models/File');
const { protect } = require('../middleware/auth');

// Configure Multer Disk Storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads');
    // Ensure uploads directory exists
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    // Generate secure unique filename
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // Limit to 10MB
});

// @route   POST /api/files/upload
// @desc    Upload file to server & save metadata
// @access  Private
router.post('/upload', protect, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No file uploaded' });
  }

  const { roomId } = req.body;
  if (!roomId) {
    // Clean up physical file if request is incomplete
    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    return res.status(400).json({ message: 'Room ID is required' });
  }

  try {
    const newFile = await File.create({
      filename: req.file.filename,
      originalName: req.file.originalname,
      uploadedBy: req.user._id,
      roomId
    });

    res.status(201).json({
      _id: newFile._id,
      filename: newFile.filename,
      originalName: newFile.originalName,
      uploadedBy: req.user.name,
      roomId,
      url: `/api/files/${newFile.filename}`,
      uploadedAt: newFile.uploadedAt
    });
  } catch (error) {
    console.error('File upload database error:', error);
    // Cleanup upload
    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ message: error.message });
  }
});

// @route   GET /api/files/:filename
// @desc    Retrieve/download uploaded file
// @access  Public
router.get('/:filename', async (req, res) => {
  try {
    const fileRecord = await File.findOne({ filename: req.params.filename });
    if (!fileRecord) {
      return res.status(404).json({ message: 'File record not found' });
    }

    const filePath = path.join(__dirname, '../uploads', fileRecord.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Physical file not found on disk' });
    }

    // Serves the file forcing download with its original name
    res.download(filePath, fileRecord.originalName);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @route   GET /api/files/room/:roomId
// @desc    Get all files uploaded in a room
// @access  Private
router.get('/room/:roomId', protect, async (req, res) => {
  try {
    const files = await File.find({ roomId: req.params.roomId })
      .populate('uploadedBy', 'name')
      .sort({ uploadedAt: 1 });

    const formattedFiles = files.map((file) => ({
      id: file._id,
      filename: file.filename,
      originalName: file.originalName,
      url: `/api/files/${file.filename}`,
      uploadedBy: file.uploadedBy ? file.uploadedBy.name : 'Unknown',
      uploadedAt: file.uploadedAt
    }));

    res.json(formattedFiles);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const controller = require('../controllers/mockExamController');
const { authenticateToken } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

router.use(authenticateToken, requireRole('ADMIN', 'TEACHER', 'ASSISTANT'));

router.get('/', controller.listMockExams);
router.post('/', controller.createMockExam);
router.get('/:id', controller.getMockExam);
router.put('/:id', controller.updateMockExam);
router.delete('/:id', controller.deleteMockExam);

module.exports = router;

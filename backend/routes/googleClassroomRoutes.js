const express = require('express');
const router = express.Router();
const uploadAssignment = require('../middleware/uploadAssignment');
const controller = require('../controllers/googleClassroomController');
const { requireRole } = require('../middleware/roleMiddleware');
const { authenticateToken } = require('../middleware/authMiddleware');

router.use(authenticateToken, requireRole('TEACHER'));

router.get('/status', controller.getStatus);
router.post('/connect', controller.connect);
router.delete('/connect', controller.disconnect);
router.get('/courses', controller.listCourses);
router.get('/courses/:courseId/coursework', controller.listCourseWork);
router.post('/classrooms/:classroomId/import', uploadAssignment.single('pdf'), controller.importCourseWork);
router.post('/assignments/:assignmentId/sync-submissions', controller.syncSubmissions);

module.exports = router;

/**
 * Vectra - My Grades routes
 */

const express = require('express');
const router = express.Router();
const gradesController = require('../controllers/gradesController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

router.get('/', gradesController.listGrades);
router.post('/', gradesController.createSemester);
router.delete('/:id', gradesController.deleteSemester);

module.exports = router;

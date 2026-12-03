/**
 * Vectra - My Grades: semesters, goals, courses and grades saved to the account
 */

const { supabaseAdmin } = require('../config/supabase');
const { ApiError } = require('../middleware/errorHandler');

const GRADES = ['A', 'B', 'C', 'D', 'E', 'F'];

/** GET /grades - all semesters with their courses, oldest first */
async function listGrades(req, res, next) {
  try {
    const { data, error } = await supabaseAdmin
      .from('grade_semesters')
      .select('id, label, part, semester_no, goal, created_at, grade_courses(course_code, course_title, units, grade)')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: true });

    if (error) throw new ApiError(400, error.message);

    const semesters = (data || []).map((s) => ({
      id: s.id,
      label: s.label,
      part: s.part,
      semester_no: s.semester_no,
      goal: Number(s.goal),
      created_at: s.created_at,
      courses: (s.grade_courses || []).map((c) => ({
        name: `${c.course_code}${c.course_title ? ` ${c.course_title}` : ''}`,
        code: c.course_code,
        units: c.units,
        grade: c.grade,
      })),
    }));

    res.json({ success: true, data: semesters });
  } catch (error) {
    next(error);
  }
}

/** POST /grades - save a semester with its courses */
async function createSemester(req, res, next) {
  try {
    const { label, part, semester_no, goal, courses = [] } = req.body;

    if (!label || ![1, 2].includes(Number(semester_no))) {
      throw new ApiError(400, 'label and semester_no (1 or 2) are required');
    }
    const goalValue = Number(goal);
    if (!(goalValue >= 0 && goalValue <= 5)) {
      throw new ApiError(400, 'goal must be between 0 and 5');
    }
    for (const c of courses) {
      if (!c.code || !(Number(c.units) > 0) || !GRADES.includes(c.grade)) {
        throw new ApiError(400, 'each course needs a code, units and a grade (A-F)');
      }
    }

    const { data: semester, error } = await supabaseAdmin
      .from('grade_semesters')
      .insert({
        user_id: req.user.id,
        label: String(label).trim(),
        part: part || null,
        semester_no: Number(semester_no),
        goal: goalValue,
      })
      .select('id')
      .single();

    if (error) throw new ApiError(400, error.message);

    if (courses.length > 0) {
      const { error: courseError } = await supabaseAdmin.from('grade_courses').insert(
        courses.map((c) => ({
          semester_id: semester.id,
          course_code: c.code,
          course_title: c.title || c.name || null,
          units: Number(c.units),
          grade: c.grade,
        }))
      );
      if (courseError) {
        await supabaseAdmin.from('grade_semesters').delete().eq('id', semester.id);
        throw new ApiError(400, courseError.message);
      }
    }

    res.status(201).json({ success: true, data: { id: semester.id } });
  } catch (error) {
    next(error);
  }
}

/** DELETE /grades/:id - remove a semester and its courses */
async function deleteSemester(req, res, next) {
  try {
    const { error } = await supabaseAdmin
      .from('grade_semesters')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id);

    if (error) throw new ApiError(400, error.message);
    res.json({ success: true, message: 'Semester removed' });
  } catch (error) {
    next(error);
  }
}

module.exports = { listGrades, createSemester, deleteSemester };

/**
 * Vectra - notifications to students: a saved notification for each student, and a push to their phones
 */

const { supabaseAdmin } = require('../config/supabase');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Sends push messages through Expo, in batches of 100. Failures are logged, not thrown. */
async function sendExpoPush(messages) {
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    try {
      const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
      if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
      const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(batch) });
      if (!res.ok) console.warn('[Push] Expo returned', res.status);
    } catch (err) {
      console.warn('[Push] Could not send:', err.message);
    }
  }
}

/**
 * Tells every student who takes a course (same department and part) about something new.
 */
async function notifyCourseStudents({ courseCode, kind, title, body }) {
  try {
    const { data: course } = await supabaseAdmin
      .from('courses')
      .select('department_id, level')
      .eq('code', courseCode)
      .limit(1)
      .maybeSingle();
    if (!course?.department_id) return;

    let query = supabaseAdmin.from('users').select('id').eq('department_id', course.department_id);
    if (course.level) query = query.eq('current_level', course.level);
    const { data: students } = await query;
    const ids = (students || []).map((s) => s.id);
    if (ids.length === 0) return;

    // A saved notification for each student, so it stays in their list
    await supabaseAdmin.from('student_notifications').insert(
      ids.map((userId) => ({ user_id: userId, kind, title, body }))
    );

    // Push to every phone those students have registered
    const { data: devices } = await supabaseAdmin
      .from('push_devices')
      .select('expo_token')
      .in('user_id', ids);
    const messages = (devices || []).map((d) => ({
      to: d.expo_token,
      title,
      body,
      data: { kind, courseCode },
      sound: 'default',
    }));
    await sendExpoPush(messages);
  } catch (err) {
    console.warn('[Notify] Could not notify students:', err.message);
  }
}

module.exports = { notifyCourseStudents, sendExpoPush };

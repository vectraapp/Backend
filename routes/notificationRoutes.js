/**
 * Vectra - notification routes: register a phone for push, and read the notifications list
 */

const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');
const { ApiError } = require('../middleware/errorHandler');

router.use(authenticate);

// POST /notifications/device  { expo_token, platform }
router.post('/device', async (req, res, next) => {
  try {
    const { expo_token, platform } = req.body;
    if (!expo_token || !String(expo_token).startsWith('ExponentPushToken')) {
      throw new ApiError(400, 'A valid Expo push token is required');
    }
    const { error } = await supabaseAdmin
      .from('push_devices')
      .upsert(
        { user_id: req.user.id, expo_token, platform: platform || null, updated_at: new Date().toISOString() },
        { onConflict: 'expo_token' }
      );
    if (error) throw new ApiError(400, error.message);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// GET /notifications - newest first
router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('student_notifications')
      .select('id, kind, title, body, read_at, created_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new ApiError(400, error.message);
    res.json({ success: true, data: data || [] });
  } catch (error) {
    next(error);
  }
});

// POST /notifications/read-all
router.post('/read-all', async (req, res, next) => {
  try {
    const { error } = await supabaseAdmin
      .from('student_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', req.user.id)
      .is('read_at', null);
    if (error) throw new ApiError(400, error.message);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

/**
 * Vectra - One-time code sign-in
 * The user gets a 6-digit code by email and types it in to sign in.
 * Switched off until OTP_LOGIN_ENABLED=true (see migrations/007_login_codes.sql).
 */

const crypto = require('crypto');
const { supabase, supabaseAdmin } = require('../config/supabase');
const { ApiError } = require('../middleware/errorHandler');
const { sendEmail } = require('../utils/email');

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function requireEnabled() {
  if (process.env.OTP_LOGIN_ENABLED !== 'true') {
    throw new ApiError(503, 'Code sign-in is not switched on yet.');
  }
}

function normaliseEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function newCode() {
  // 6 digits, uniformly random
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function hashCode(code, email) {
  return crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'dev-only-secret')
    .update(`${email}:${code}`)
    .digest('hex');
}

/**
 * POST /auth/code/request  { email }
 * Always answers the same way, so it does not reveal which emails have accounts.
 */
async function requestCode(req, res, next) {
  try {
    requireEnabled();
    const email = normaliseEmail(req.body.email);
    if (!email || !/\S+@\S+\.\S+/.test(email)) {
      throw new ApiError(400, 'A valid email is required');
    }

    const { data: account } = await supabaseAdmin
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (account) {
      const code = newCode();

      // Only the newest code is valid
      await supabaseAdmin
        .from('login_codes')
        .update({ used_at: new Date().toISOString() })
        .eq('email', email)
        .is('used_at', null);

      const { error } = await supabaseAdmin.from('login_codes').insert({
        email,
        code_hash: hashCode(code, email),
        expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
      });
      if (error) throw new ApiError(500, 'Could not create a sign-in code');

      const sent = await sendEmail({
        to: email,
        subject: 'Your Vectra sign-in code',
        text: `Your Vectra sign-in code is ${code}. It expires in 10 minutes. If you did not ask for this, ignore this email.`,
        html: `<p>Your Vectra sign-in code is <strong style="font-size:20px">${code}</strong>.</p><p>It expires in 10 minutes. If you did not ask for this, ignore this email.</p>`,
      });
      // sendEmail reports success when no email key is set, so check for that too
      if (!sent.success || sent.skipped) {
        throw new ApiError(503, 'Could not send the sign-in code. Try again later.');
      }
    }

    res.json({
      success: true,
      message: 'If an account exists for this email, a code has been sent.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /auth/code/verify  { email, code }
 * Uses the code once. On success returns the same shape as sign-in.
 */
async function verifyCode(req, res, next) {
  try {
    requireEnabled();
    const email = normaliseEmail(req.body.email);
    const code = String(req.body.code || '').trim();
    if (!email || !/^\d{6}$/.test(code)) {
      throw new ApiError(400, 'Email and the 6-digit code are required');
    }

    const { data: row } = await supabaseAdmin
      .from('login_codes')
      .select('*')
      .eq('email', email)
      .is('used_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const invalid = new ApiError(401, 'That code is not valid. Check it and try again.');
    if (!row) throw invalid;
    if (row.attempts >= MAX_ATTEMPTS) {
      throw new ApiError(429, 'Too many wrong attempts. Request a new code.');
    }

    const expected = Buffer.from(row.code_hash, 'hex');
    const given = Buffer.from(hashCode(code, email), 'hex');
    const matches = expected.length === given.length && crypto.timingSafeEqual(expected, given);

    if (!matches) {
      await supabaseAdmin
        .from('login_codes')
        .update({ attempts: row.attempts + 1 })
        .eq('id', row.id);
      throw invalid;
    }

    // Use the code once: only the request that clears used_at signs in
    const { data: claimed } = await supabaseAdmin
      .from('login_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('used_at', null)
      .select('id')
      .maybeSingle();
    if (!claimed) throw invalid;

    // Create a Supabase session for this account without a password
    const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });
    if (linkError || !link?.properties?.hashed_token) {
      throw new ApiError(500, 'Could not sign you in. Try again.');
    }

    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: link.properties.hashed_token,
      type: 'magiclink',
    });
    if (error || !data.session) {
      throw new ApiError(500, 'Could not sign you in. Try again.');
    }

    const { data: profile } = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    res.json({
      success: true,
      data: {
        user: { ...data.user, profile },
        session: data.session,
      },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { requestCode, verifyCode };

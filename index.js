const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('node:crypto');

admin.initializeApp();
const ADMIN_ACCESS_CODE = defineSecret('SOULX_ADMIN_ACCESS_CODE');
const ADMIN_UID = defineSecret('SOULX_ADMIN_UID');

exports.verifySoulxAdmin = onCall({
  region: 'us-central1',
  secrets: [ADMIN_ACCESS_CODE, ADMIN_UID],
  enforceAppCheck: false,
}, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in with the owner Firebase account first.');
  const expectedUid = ADMIN_UID.value().trim();
  if (!expectedUid || request.auth.uid !== expectedUid) {
    throw new HttpsError('permission-denied', 'This Firebase account is not the configured SOULX owner.');
  }
  const supplied = typeof request.data?.accessCode === 'string' ? request.data.accessCode : '';
  const expected = ADMIN_ACCESS_CODE.value();
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!matches) throw new HttpsError('permission-denied', 'Incorrect admin access code.');
  const record = await admin.auth().getUser(request.auth.uid);
  await admin.auth().setCustomUserClaims(request.auth.uid, {
    ...(record.customClaims || {}),
    soulxAdmin: true,
  });
  return { ok: true, admin: true };
});


exports.sxAdminSetUserDisabled = onCall({ region: 'us-central1' }, async (request) => {
  if (!request.auth || request.auth.token.soulxAdmin !== true) {
    throw new HttpsError('permission-denied', 'Verified SOULX administrator access is required.');
  }
  const uid = typeof request.data?.uid === 'string' ? request.data.uid : '';
  const disabled = request.data?.disabled;
  if (!uid || uid.length > 128 || typeof disabled !== 'boolean') {
    throw new HttpsError('invalid-argument', 'A valid user UID and disabled boolean are required.');
  }
  if (uid === request.auth.uid) throw new HttpsError('failed-precondition', 'The owner account cannot disable itself.');
  try {
    await admin.auth().updateUser(uid, { disabled });
    return { ok: true, uid, disabled };
  } catch (e) {
    if (e.code === 'auth/user-not-found') throw new HttpsError('not-found', 'Firebase user not found.');
    throw new HttpsError('internal', 'Could not update the Firebase account.');
  }
});


// Owner-only migration helper: rebuild public directory entries for legacy Firebase Auth users
// without deleting or changing their UIDs, private data, chats, or friend relationships.
exports.repairSoulxDirectory = onCall({ region: 'us-central1', secrets: [ADMIN_UID] }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const expectedUid = ADMIN_UID.value().trim();
  if (!expectedUid || request.auth.uid !== expectedUid || request.auth.token.soulxAdmin !== true) {
    throw new HttpsError('permission-denied', 'Verified SOULX owner access is required.');
  }
  const db = admin.database();
  let nextPageToken;
  let checked = 0, published = 0;
  const root = db.ref();
  do {
    const page = await admin.auth().listUsers(1000, nextPageToken);
    nextPageToken = page.pageToken;
    const updates = {};
    for (const account of page.users) {
      checked++;
      const snap = await db.ref('users/' + account.uid).get();
      const profile = snap.val();
      if (!profile || !profile.username || !profile.name) continue;
      const username = String(profile.username).trim().toLowerCase();
      if (!/^[a-z0-9._]{3,24}$/.test(username)) continue;
      const visibility = profile.visibility || 'everyone';
      if (visibility === 'nobody') continue;
      const publicProfile = {
        uid: account.uid,
        name: String(profile.name).slice(0, 40),
        username,
        status: 'active',
        visibility,
        photoVisibility: profile.photoVisibility || 'everyone',
        aboutVisibility: profile.aboutVisibility || 'everyone',
        photo: profile.photo || account.photoURL || '',
        about: profile.about || '',
        updatedAt: Date.now()
      };
      updates['publicProfiles/' + account.uid] = publicProfile;
      updates['publicProfileIndex/' + account.uid] = { uid: account.uid, visibility, active: true, updatedAt: Date.now() };
      published++;
    }
    if (Object.keys(updates).length) await root.update(updates);
  } while (nextPageToken);
  return { ok: true, checked, repaired: checked, published };
});

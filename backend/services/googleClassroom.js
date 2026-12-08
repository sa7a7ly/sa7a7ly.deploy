const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const GoogleConnection = require('../models/GoogleConnection');

// Scopes the teacher grants when connecting Google Classroom.
// Keep this list in sync with frontend/src/components/GoogleClassroomImportModal.js
const GOOGLE_CLASSROOM_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.students.readonly',
  'https://www.googleapis.com/auth/classroom.rosters.readonly',
  'https://www.googleapis.com/auth/classroom.profile.emails',
  'https://www.googleapis.com/auth/drive.readonly',
];

const REQUIRED_SCOPES = GOOGLE_CLASSROOM_SCOPES.filter((scope) => scope.startsWith('https://'));

const CLASSROOM_API = 'https://classroom.googleapis.com/v1';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const MAX_FILE_BYTES = 25 * 1024 * 1024;

// Google Docs editors files are exported to PDF; everything else must already be a PDF.
const EXPORTABLE_MIME_TYPES = new Set([
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.presentation',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.drawing',
]);

class GoogleClassroomError extends Error {
  constructor(message, status = 400, code = 'GOOGLE_CLASSROOM_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function createOAuthClient() {
  if (!isConfigured()) {
    throw new GoogleClassroomError(
      'Google Classroom is not configured on the server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).',
      503,
      'NOT_CONFIGURED'
    );
  }
  // 'postmessage' is the redirect URI used by the Google Identity Services popup code flow.
  return new OAuth2Client(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, 'postmessage');
}

// ---------- refresh token encryption (AES-256-GCM) ----------

function getEncryptionKey() {
  const secret = process.env.GOOGLE_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new GoogleClassroomError('Token encryption secret is not configured.', 500, 'NOT_CONFIGURED');
  }
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function encryptToken(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString('base64')).join('.');
}

function decryptToken(payload) {
  const [iv, tag, encrypted] = String(payload || '').split('.').map((part) => Buffer.from(part, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

// ---------- connection ----------

async function exchangeCodeAndSave(userId, code) {
  const client = createOAuthClient();
  let tokens;
  try {
    ({ tokens } = await client.getToken(code));
  } catch (err) {
    throw new GoogleClassroomError('Google rejected the sign-in. Please try connecting again.', 400, 'BAD_CODE');
  }

  const grantedScopes = String(tokens.scope || '').split(/\s+/).filter(Boolean);
  const missingScopes = REQUIRED_SCOPES.filter((scope) => !grantedScopes.includes(scope));
  if (missingScopes.length > 0) {
    throw new GoogleClassroomError(
      'Please allow all the requested Google Classroom and Drive permissions, then connect again.',
      400,
      'MISSING_SCOPES'
    );
  }

  let googleEmail = '';
  if (tokens.id_token) {
    try {
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      googleEmail = String(ticket.getPayload()?.email || '').toLowerCase();
    } catch {
      googleEmail = '';
    }
  }

  const existing = await GoogleConnection.findOne({ userId }).select('+encryptedRefreshToken');
  let encryptedRefreshToken = existing?.encryptedRefreshToken || null;
  if (tokens.refresh_token) {
    encryptedRefreshToken = encryptToken(tokens.refresh_token);
  }
  if (!encryptedRefreshToken) {
    throw new GoogleClassroomError(
      'Google did not return offline access. Remove sa7a7ly from your Google account permissions and connect again.',
      400,
      'NO_REFRESH_TOKEN'
    );
  }

  return GoogleConnection.findOneAndUpdate(
    { userId },
    {
      $set: {
        googleEmail,
        encryptedRefreshToken,
        scopes: grantedScopes,
        connectedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  );
}

async function disconnect(userId) {
  const connection = await GoogleConnection.findOne({ userId }).select('+encryptedRefreshToken');
  if (!connection) return;
  try {
    const client = createOAuthClient();
    await client.revokeToken(decryptToken(connection.encryptedRefreshToken));
  } catch {
    // The token may already be revoked; removing our copy is what matters.
  }
  await GoogleConnection.deleteOne({ _id: connection._id });
}

async function getAuthorizedClient(userId) {
  const connection = await GoogleConnection.findOne({ userId }).select('+encryptedRefreshToken');
  if (!connection) {
    throw new GoogleClassroomError('Connect your Google account first.', 400, 'NOT_CONNECTED');
  }
  const client = createOAuthClient();
  client.setCredentials({ refresh_token: decryptToken(connection.encryptedRefreshToken) });
  GoogleConnection.updateOne({ _id: connection._id }, { $set: { lastUsedAt: new Date() } }).catch(() => null);
  return client;
}

function mapGoogleError(err) {
  if (err instanceof GoogleClassroomError) return err;
  const status = Number(err?.response?.status || err?.status || 0);
  const apiMessage = err?.response?.data?.error?.message || err?.message || '';
  if (String(apiMessage).includes('invalid_grant')) {
    return new GoogleClassroomError(
      'Your Google connection expired or was removed. Please connect Google Classroom again.',
      401,
      'RECONNECT_REQUIRED'
    );
  }
  if (status === 403) {
    return new GoogleClassroomError(
      apiMessage || 'Google denied access. Your school admin may need to allow this app.',
      403,
      'FORBIDDEN'
    );
  }
  if (status === 404) {
    return new GoogleClassroomError('That Google Classroom item was not found.', 404, 'NOT_FOUND');
  }
  return new GoogleClassroomError(apiMessage || 'Google Classroom request failed.', 502, 'GOOGLE_ERROR');
}

async function googleGet(client, url, params) {
  try {
    const res = await client.request({ url, method: 'GET', params });
    return res.data;
  } catch (err) {
    throw mapGoogleError(err);
  }
}

async function listAllPages(client, url, params, key) {
  const items = [];
  let pageToken;
  for (let i = 0; i < 50; i += 1) {
    const pageParams = { ...params, pageSize: 100 };
    if (pageToken) pageParams.pageToken = pageToken;
    const data = await googleGet(client, url, pageParams);
    items.push(...(data?.[key] || []));
    pageToken = data?.nextPageToken;
    if (!pageToken) break;
  }
  return items;
}

// ---------- Classroom API ----------

async function listCourses(client) {
  const courses = await listAllPages(
    client,
    `${CLASSROOM_API}/courses`,
    { teacherId: 'me', courseStates: 'ACTIVE' },
    'courses'
  );
  return courses.map((course) => ({
    id: course.id,
    name: course.name || '',
    section: course.section || '',
    alternateLink: course.alternateLink || '',
  }));
}

function toDueDate(courseWork) {
  const d = courseWork?.dueDate;
  if (!d?.year || !d?.month || !d?.day) return null;
  const t = courseWork.dueTime || {};
  // Classroom due dates/times are in UTC.
  return new Date(Date.UTC(d.year, d.month - 1, d.day, t.hours || 0, t.minutes || 0));
}

function driveFilesFromMaterials(materials) {
  return (materials || [])
    .map((material) => material?.driveFile?.driveFile)
    .filter((file) => file?.id)
    .map((file) => ({ id: file.id, title: file.title || '', alternateLink: file.alternateLink || '' }));
}

function normalizeCourseWork(courseWork) {
  return {
    id: courseWork.id,
    title: courseWork.title || '',
    description: courseWork.description || '',
    maxPoints: Number(courseWork.maxPoints) || null,
    dueAt: toDueDate(courseWork),
    alternateLink: courseWork.alternateLink || '',
    workType: courseWork.workType || '',
    attachments: driveFilesFromMaterials(courseWork.materials),
  };
}

async function listCourseWork(client, courseId) {
  const items = await listAllPages(
    client,
    `${CLASSROOM_API}/courses/${encodeURIComponent(courseId)}/courseWork`,
    { courseWorkStates: 'PUBLISHED', orderBy: 'updateTime desc' },
    'courseWork'
  );
  return items.filter((item) => item.workType === 'ASSIGNMENT').map(normalizeCourseWork);
}

async function getCourse(client, courseId) {
  return googleGet(client, `${CLASSROOM_API}/courses/${encodeURIComponent(courseId)}`);
}

async function getCourseWork(client, courseId, courseWorkId) {
  const data = await googleGet(
    client,
    `${CLASSROOM_API}/courses/${encodeURIComponent(courseId)}/courseWork/${encodeURIComponent(courseWorkId)}`
  );
  return normalizeCourseWork(data);
}

async function listTurnedInSubmissions(client, courseId, courseWorkId) {
  const items = await listAllPages(
    client,
    `${CLASSROOM_API}/courses/${encodeURIComponent(courseId)}/courseWork/${encodeURIComponent(
      courseWorkId
    )}/studentSubmissions`,
    { states: ['TURNED_IN', 'RETURNED'] },
    'studentSubmissions'
  );
  return items.map((item) => ({
    id: item.id,
    userId: item.userId,
    state: item.state,
    late: Boolean(item.late),
    attachments: (item.assignmentSubmission?.attachments || [])
      .map((attachment) => attachment?.driveFile)
      .filter((file) => file?.id)
      .map((file) => ({ id: file.id, title: file.title || '' })),
  }));
}

async function getUserProfile(client, googleUserId) {
  const data = await googleGet(client, `${CLASSROOM_API}/userProfiles/${encodeURIComponent(googleUserId)}`);
  return {
    name: data?.name?.fullName || '',
    email: String(data?.emailAddress || '').toLowerCase(),
  };
}

// ---------- Drive ----------

// Returns { buffer, name } as a PDF, or throws NOT_PDF when the file can't become a PDF.
async function downloadDriveFileAsPdf(client, fileId) {
  const meta = await googleGet(client, `${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    fields: 'id,name,mimeType,size',
    supportsAllDrives: true,
  });

  const mimeType = meta?.mimeType || '';
  let url;
  let params;
  if (mimeType === 'application/pdf') {
    if (Number(meta.size || 0) > MAX_FILE_BYTES) {
      throw new GoogleClassroomError('The file is larger than 25 MB.', 400, 'TOO_LARGE');
    }
    url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}`;
    params = { alt: 'media', supportsAllDrives: true };
  } else if (EXPORTABLE_MIME_TYPES.has(mimeType)) {
    url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}/export`;
    params = { mimeType: 'application/pdf' };
  } else {
    throw new GoogleClassroomError(`"${meta?.name || 'File'}" is not a PDF or Google Doc.`, 400, 'NOT_PDF');
  }

  let res;
  try {
    res = await client.request({ url, method: 'GET', params, responseType: 'arraybuffer' });
  } catch (err) {
    throw mapGoogleError(err);
  }
  const buffer = Buffer.from(res.data);
  if (buffer.length > MAX_FILE_BYTES) {
    throw new GoogleClassroomError('The file is larger than 25 MB.', 400, 'TOO_LARGE');
  }
  const baseName = String(meta?.name || 'google-file').replace(/\.pdf$/i, '');
  return { buffer, name: `${baseName}.pdf` };
}

module.exports = {
  GOOGLE_CLASSROOM_SCOPES,
  GoogleClassroomError,
  isConfigured,
  exchangeCodeAndSave,
  disconnect,
  getAuthorizedClient,
  listCourses,
  getCourse,
  listCourseWork,
  getCourseWork,
  listTurnedInSubmissions,
  getUserProfile,
  downloadDriveFileAsPdf,
};

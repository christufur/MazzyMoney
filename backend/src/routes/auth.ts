import { createRouter } from '../http/types';
import { registerUser, loginUser, toPublicUser } from '../services/authService';
import { authenticateToken } from '../middleware/auth';

const router = createRouter();

// POST /api/auth/register
router.post('/register', async (c) => {
  try {
    const { email, password, fullName, inviteCode } = c.var.body;

    if (!email || !password || !fullName) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const result = await registerUser(email, password, fullName, inviteCode);

    return c.json(result, 201);
  } catch (error: any) {
    console.error('Error registering user', error);

    if (error.message === 'User already exists') {
      return c.json({ error: 'User already exists' }, 409);
    }

    if (error.message === 'Invite code required') {
      return c.json({ error: 'Invite code required' }, 403);
    }

    return c.json({ error: 'Internal server error' }, 500);
  }
});

// POST /api/auth/login  
router.post('/login', async (c) => {
  try {
    const { email, password } = c.var.body;

    if (!email || !password) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const result = await loginUser(email, password);
    return c.json(result);
  } catch (error: any) {
    console.error('Error logging in user', error);

    if (error.message === 'Invalid credentials') {
      return c.json({ error: 'Invalid credentials' }, 401);
    }

    return c.json({ error: 'internal server error' }, 500)
  }
});

// The middleware has just loaded this user, so there is nothing left to query.
router.get('/me', authenticateToken, (c) => c.json({ user: toPublicUser(c.var.user) }));

export default router;

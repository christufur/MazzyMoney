import { createRouter } from '../http/types';
import { registerUser, loginUser, toPublicUser } from '../services/authService';
import { authenticateToken } from '../middleware/auth';

const router = createRouter();

// POST /api/auth/register
router.post('/register', async (c) => {
  // Your implementation here
  try {
    // extract email, password, fullName from c.var.body
    const { email, password, fullName, inviteCode } = c.var.body ?? {};

    // validating required fields
    if (!email || !password || !fullName) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    // call registerUser service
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
  // Your implementation here
  try {
    // extract email, password from c.var.body
    const { email, password } = c.var.body ?? {};

    // validating required fields 
    if (!email || !password) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    //call loginUser service
    const result = await loginUser(email, password);
    return c.json(result);
  } catch (error: any) {
    console.error('Error logging in user', error);

    if (error.message === 'Invalid credentials') {
      return c.json({ error: 'Invalid credentials' }, 401);
    }

    if (error.message === 'User not found') {
      return c.json({ error: 'User not found' }, 404);
    }

    return c.json({ error: 'internal server error' }, 500)
  }
});

// The middleware has just loaded this user, so there is nothing left to query.
router.get('/me', authenticateToken, (c) => c.json({ user: toPublicUser(c.var.user) }));

export default router;

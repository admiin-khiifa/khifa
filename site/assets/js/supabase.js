import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.2?bundle';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
    persistSession: true,
  },
});

export const PROJECT_IMAGES_BUCKET = 'khifa-project-images';
export const PROJECT_VERIFICATION_BUCKET = 'khifa-project-verification';
export const AVATAR_BUCKET = 'khifa-avatars';

CREATE TABLE IF NOT EXISTS public.learner_learning_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  playback_speed text NOT NULL DEFAULT '1',
  video_quality text NOT NULL DEFAULT 'auto',
  autoplay_next_lesson boolean NOT NULL DEFAULT true,
  captions_language text NOT NULL DEFAULT 'English',
  remember_playback_position boolean NOT NULL DEFAULT true,
  weekly_learning_reminder boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT learner_learning_preferences_playback_speed_check
    CHECK (playback_speed IN ('0.5', '0.75', '1', '1.25', '1.5', '1.75', '2')),
  CONSTRAINT learner_learning_preferences_video_quality_check
    CHECK (video_quality IN ('auto', '1080p', '720p', '480p', '360p')),
  CONSTRAINT learner_learning_preferences_captions_language_check
    CHECK (captions_language IN ('English', 'Spanish', 'French', 'German', 'Portuguese', 'Off'))
);

ALTER TABLE public.learner_learning_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners view own learning preferences" ON public.learner_learning_preferences;
CREATE POLICY "Learners view own learning preferences" ON public.learner_learning_preferences
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Learners create own learning preferences" ON public.learner_learning_preferences;
CREATE POLICY "Learners create own learning preferences" ON public.learner_learning_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Learners update own learning preferences" ON public.learner_learning_preferences;
CREATE POLICY "Learners update own learning preferences" ON public.learner_learning_preferences
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.learner_learning_preferences TO authenticated;

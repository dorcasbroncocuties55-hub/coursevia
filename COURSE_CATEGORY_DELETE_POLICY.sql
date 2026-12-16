-- Allow creators to remove only categories they created.
-- Categories referenced by courses remain protected by the category_id foreign key.

DROP POLICY IF EXISTS "Creators delete their own course categories" ON public.categories;
CREATE POLICY "Creators delete their own course categories" ON public.categories
  FOR DELETE TO authenticated
  USING (
    creator_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.role = 'creator'
    )
  );

GRANT DELETE ON public.categories TO authenticated;

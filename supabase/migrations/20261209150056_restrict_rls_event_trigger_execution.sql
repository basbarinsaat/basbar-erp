-- This function is invoked by the database event trigger, not by API callers.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

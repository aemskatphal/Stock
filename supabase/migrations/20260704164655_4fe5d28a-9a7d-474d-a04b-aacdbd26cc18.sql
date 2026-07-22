
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.my_org() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.dashboard_stats(public.org_dept) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_org() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_stats(public.org_dept) TO authenticated;

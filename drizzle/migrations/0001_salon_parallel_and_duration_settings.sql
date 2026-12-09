ALTER TABLE public.salons ADD COLUMN parallel_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.salons ADD COLUMN show_durations boolean NOT NULL DEFAULT true;
ALTER TABLE public.specialists ADD COLUMN allows_parallel boolean NOT NULL DEFAULT true;
import {
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { MeetingPage } from '@/routes/meeting-page';
import { MeetingsPage } from '@/routes/meetings-page';
import { NotFoundPage } from '@/routes/not-found-page';
import { RootLayout } from '@/routes/root-layout';

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});

const meetingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: MeetingsPage,
});

const meetingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/meetings/$meetingId',
  component: MeetingPage,
});

const routeTree = rootRoute.addChildren([meetingsRoute, meetingRoute]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

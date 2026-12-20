import {
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { MeetingPage } from '@/routes/meeting-page';
import { MeetingsPage } from '@/routes/meetings-page';
import { NotFoundPage } from '@/routes/not-found-page';
import { RootLayout } from '@/routes/root-layout';
import { SharedItemsPage } from '@/routes/shared-items-page';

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

const sharedItemsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/shared-with-me',
  component: SharedItemsPage,
});

const routeTree = rootRoute.addChildren([
  meetingsRoute,
  meetingRoute,
  sharedItemsRoute,
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

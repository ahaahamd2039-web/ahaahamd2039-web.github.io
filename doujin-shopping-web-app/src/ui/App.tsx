import { Navigate, Route, Routes } from 'react-router-dom'
import {
  BackupService,
  BrowserImageService,
  createApplicationDependencies,
  EventController,
  EventRouteController,
  MapController,
  ObjectUrlRegistry,
  PurchaseController,
  ShoppingController,
} from '../application'
import { createRepositories, IndexedDbBackupStore } from '../repository'
import './App.css'
import { EventFormPage } from './events/EventFormPage'
import {
  EventListPage,
  type EventManagementController,
} from './events/EventListPage'
import type { BackupController } from './events/DataManagement'
import {
  MapPage,
  type MapImageUrls,
  type MapPageController,
} from './map/MapPage'
import {
  ShoppingListPage,
  type ShoppingListController,
} from './shopping/ShoppingListPage'
import {
  ShoppingModePage,
  type ShoppingModeController,
} from './purchase/ShoppingModePage'
import { EventLayout } from './shell/AppShell'
import { AppStatusProvider, AppStatusRegion } from './shell/AppStatus'
import { PwaUpdatePrompt } from './shell/PwaUpdatePrompt'

const defaultRepositories = createRepositories()
const defaultEventRouteController = new EventRouteController(
  defaultRepositories.events,
)
const defaultEventController = new EventController(
  createApplicationDependencies({ events: defaultRepositories.events }),
)
const defaultShoppingController = new ShoppingController(
  createApplicationDependencies({
    events: defaultRepositories.events,
    circles: defaultRepositories.circles,
    items: defaultRepositories.items,
    images: defaultRepositories.images,
  }),
)
const defaultMapController = new MapController(
  createApplicationDependencies({
    events: defaultRepositories.events,
    circles: defaultRepositories.circles,
    items: defaultRepositories.items,
    images: defaultRepositories.images,
    maps: defaultRepositories.maps,
    markers: defaultRepositories.markers,
  }),
  new BrowserImageService(),
)
/** 会場マップ・サークル画像で共有する、Object URLの生成と解放を管理するレジストリ。 */
const defaultMapImageUrls = new ObjectUrlRegistry()
const defaultPurchaseController = new PurchaseController(
  createApplicationDependencies({
    events: defaultRepositories.events,
    circles: defaultRepositories.circles,
    items: defaultRepositories.items,
    images: defaultRepositories.images,
  }),
)

const defaultBackupController = new BackupService(new IndexedDbBackupStore())

export function App({
  eventRouteController = defaultEventRouteController,
  eventController = defaultEventController,
  shoppingController = defaultShoppingController,
  mapController = defaultMapController,
  mapImageUrls = defaultMapImageUrls,
  purchaseController = defaultPurchaseController,
  backupController = defaultBackupController,
}: {
  eventRouteController?: EventRouteController
  eventController?: EventManagementController
  shoppingController?: ShoppingListController
  mapController?: MapPageController
  mapImageUrls?: MapImageUrls
  purchaseController?: ShoppingModeController
  backupController?: BackupController
}) {
  return (
    <AppStatusProvider>
      <Routes>
        <Route
          path="/events"
          element={
            <EventListPage
              controller={eventController}
              backupController={backupController}
            />
          }
        />
        <Route
          path="/events/new"
          element={
            <EventFormPage
              controller={eventController}
              routeController={eventRouteController}
            />
          }
        />
        <Route
          path="/events/:eventId/edit"
          element={
            <EventFormPage
              controller={eventController}
              routeController={eventRouteController}
            />
          }
        />
        <Route
          path="/events/:eventId"
          element={<EventLayout controller={eventRouteController} />}
        >
          <Route index element={<Navigate to="list" replace />} />
          <Route
            path="list"
            element={
              <ShoppingListPage
                controller={shoppingController}
                imageUrls={mapImageUrls}
              />
            }
          />
          <Route
            path="maps"
            element={
              <MapPage controller={mapController} imageUrls={mapImageUrls} />
            }
          />
          <Route
            path="shop"
            element={
              <ShoppingModePage
                controller={purchaseController}
                imageUrls={mapImageUrls}
              />
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/events" replace />} />
      </Routes>
      <AppStatusRegion />
      <PwaUpdatePrompt />
    </AppStatusProvider>
  )
}

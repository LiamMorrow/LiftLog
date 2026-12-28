import { ExerciseDescriptor } from '@liftlog/models/exercise-models';
import { CardioExerciseSetBlueprintJSON } from '@liftlog/models/storage/versions/latest';
import { createAction, createSlice, PayloadAction, UnknownAction } from '@reduxjs/toolkit';

const initialState: AppState = {
  isHydrated: false,
  currentSnackbar: undefined,
  exerciseSearchResult: undefined,
  cardioSetEdit: undefined,
  routeEditorInput: undefined,
  routeEditorOutput: undefined,
};

type AppState = {
  isHydrated: boolean;
  currentSnackbar: SnackbarDescriptor | undefined;
  exerciseSearchResult: ExerciseSearchResult | undefined;
  cardioSetEdit: CardioSetEdit | undefined;
  routeEditorInput: RouteEditorMessage | undefined;
  routeEditorOutput: RouteEditorMessage | undefined;
};

// The exercise search is its own route, so it hands its result back through the store rather than a
// callback. The requestId ties a result to the searcher that opened it, so a result is never applied
// to a searcher that did not ask for it.
export type ExerciseSearchResult = {
  requestId: string;
  exercise: ExerciseDescriptor;
};

// Same handoff for the cardio set editor route, sent on every change so the exercise editor below it stays
// live. A null set means the set was removed.
export type CardioSetEdit = {
  requestId: string;
  setIndex: number;
  set: CardioExerciseSetBlueprintJSON | null;
};

// The generic form of the handoffs above, used through useRouteEditor: the opener posts the value to edit, and the
// route posts each change back.
export type RouteEditorMessage = {
  requestId: string;
  value: unknown;
};

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {
    setIsHydrated(state, action: PayloadAction<boolean>) {
      state.isHydrated = action.payload;
    },

    setCurrentSnackbar(state, action: PayloadAction<SnackbarDescriptor | undefined>) {
      state.currentSnackbar = action.payload;
    },

    setExerciseSearchResult(state, action: PayloadAction<ExerciseSearchResult>) {
      state.exerciseSearchResult = action.payload;
    },

    clearExerciseSearchResult(state) {
      state.exerciseSearchResult = undefined;
    },

    setCardioSetEdit(state, action: PayloadAction<CardioSetEdit>) {
      state.cardioSetEdit = action.payload;
    },

    clearCardioSetEdit(state) {
      state.cardioSetEdit = undefined;
    },

    setRouteEditorInput(state, action: PayloadAction<RouteEditorMessage>) {
      state.routeEditorInput = action.payload;
    },

    setRouteEditorOutput(state, action: PayloadAction<RouteEditorMessage>) {
      state.routeEditorOutput = action.payload;
    },

    clearRouteEditorOutput(state) {
      state.routeEditorOutput = undefined;
    },
  },
});

export const initializeAppStateSlice = createAction('initializeAppStateSlice');

export const shareString = createAction<{ title: string; value: string }>('shareString');
export const copyLogs = createAction('copyLogs');

export type SnackbarDescriptor =
  | {
      text: string;
      action?: undefined;
      dispatchAction?: undefined;
      onAction?: undefined;
    }
  | {
      text: string;
      action: string;
      dispatchAction: UnknownAction | UnknownAction[];
      onAction?: undefined;
    }
  | {
      text: string;
      action: string;
      onAction: () => void;
      dispatchAction?: undefined;
    };
export const showSnackbar = createAction<SnackbarDescriptor & { duration?: number }>('snackBarWithAction');

export const {
  setIsHydrated,
  setCurrentSnackbar,
  setExerciseSearchResult,
  clearExerciseSearchResult,
  setCardioSetEdit,
  clearCardioSetEdit,
  setRouteEditorInput,
  setRouteEditorOutput,
  clearRouteEditorOutput,
} = appSlice.actions;

export const appReducer = appSlice.reducer;

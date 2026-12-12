import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { authApi } from '../../api/authApi';

// `tenant-selection` is an authenticated-but-not-yet-session state. The
// selection token is held only in Redux memory and is never persisted.
const initialState = {
  user: null,
  accessToken: null,
  status: 'idle', // idle | loading | authenticated | unauthenticated | tenant-selection
  error: null,
  tenantSelection: null,
  selectionLoading: false,
  selectionError: null,
  switchingTenant: false,
  switchTenantError: null,
  sessionExpired: false,
};

export const bootstrapAuth = createAsyncThunk(
  'auth/bootstrap',
  async (_, { rejectWithValue }) => {
    try {
      const { data } = await authApi.refreshToken();
      return data.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || 'Not authenticated');
    }
  },
  {
    condition: (_, { getState }) => getState().auth.status === 'idle',
  }
);

export const loginUser = createAsyncThunk('auth/login', async (credentials, { rejectWithValue }) => {
  try {
    const { data } = await authApi.login(credentials);
    return data.data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || (err.response ? 'Login failed' : 'Unable to reach the server. Please try again.'));
  }
});

export const selectTenantUser = createAsyncThunk('auth/selectTenant', async ({ selectionToken, tenantId }, { rejectWithValue }) => {
  try {
    const { data } = await authApi.selectTenant({ selectionToken, tenantId });
    return data.data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Unable to select this organization. Please sign in again.');
  }
});

export const switchTenantUser = createAsyncThunk('auth/switchTenant', async (tenantId, { rejectWithValue }) => {
  try {
    const { data } = await authApi.switchTenant({ tenantId });
    return data.data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Unable to switch organizations.');
  }
});

export const loginWithGoogle = createAsyncThunk('auth/loginGoogle', async (payload, { rejectWithValue }) => {
  try {
    const { data } = await authApi.loginWithGoogle(payload);
    return data.data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Google Sign-In failed');
  }
});

export const loginWithMicrosoft = createAsyncThunk('auth/loginMicrosoft', async (payload, { rejectWithValue }) => {
  try {
    const { data } = await authApi.loginWithMicrosoft(payload);
    return data.data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Microsoft Sign-In failed');
  }
});

export const loginWithFace = createAsyncThunk('auth/loginFace', async (payload, { rejectWithValue }) => {
  try {
    const { data } = await authApi.loginWithFace(payload || {});
    return data.data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Biometric Face Verification failed');
  }
});

export const logoutUser = createAsyncThunk('auth/logout', async () => {
  try {
    await authApi.logout();
  } catch {
    // Clear local auth state even if the server is unavailable.
  }
});

export const refreshCurrentUser = createAsyncThunk('auth/me', async () => {
  const { data } = await authApi.me();
  return data.data.user;
});

const setAuthenticated = (state, payload) => {
  state.user = payload.user;
  state.accessToken = payload.accessToken;
  state.status = 'authenticated';
  state.tenantSelection = null;
  state.selectionLoading = false;
  state.selectionError = null;
  state.switchingTenant = false;
  state.switchTenantError = null;
  state.sessionExpired = false;
  state.error = null;
};

const clearAuthentication = (state) => {
  state.user = null;
  state.accessToken = null;
  state.tenantSelection = null;
  state.selectionLoading = false;
  state.selectionError = null;
  state.switchingTenant = false;
  state.switchTenantError = null;
  state.status = 'unauthenticated';
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setAccessToken(state, action) {
      state.accessToken = action.payload;
    },
    logout(state) {
      clearAuthentication(state);
    },
    sessionExpired(state) {
      clearAuthentication(state);
      state.sessionExpired = true;
    },
    clearAuthError(state) {
      state.error = null;
      state.selectionError = null;
      state.switchTenantError = null;
      state.sessionExpired = false;
    },
    clearTenantSelection(state) {
      state.tenantSelection = null;
      state.selectionError = null;
      if (state.status === 'tenant-selection') state.status = 'unauthenticated';
    },
    updateCurrentEmployee(state, action) {
      if (state.user) state.user.employee = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapAuth.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(bootstrapAuth.fulfilled, (state, action) => {
        setAuthenticated(state, action.payload);
      })
      .addCase(bootstrapAuth.rejected, (state) => {
        clearAuthentication(state);
      })
      .addCase(loginUser.pending, (state) => {
        state.status = 'loading';
        state.error = null;
        state.tenantSelection = null;
        state.selectionError = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        if (action.payload.requiresTenantSelection) {
          state.user = null;
          state.accessToken = null;
          state.tenantSelection = action.payload;
          state.status = 'tenant-selection';
          state.sessionExpired = false;
          state.error = null;
        } else {
          setAuthenticated(state, action.payload);
        }
      })
      .addCase(loginUser.rejected, (state, action) => {
        clearAuthentication(state);
        state.error = action.payload;
      })
      .addCase(selectTenantUser.pending, (state) => {
        state.selectionLoading = true;
        state.selectionError = null;
      })
      .addCase(selectTenantUser.fulfilled, (state, action) => {
        setAuthenticated(state, action.payload);
      })
      .addCase(selectTenantUser.rejected, (state, action) => {
        state.selectionLoading = false;
        state.selectionError = action.payload;
      })
      .addCase(switchTenantUser.pending, (state) => {
        state.switchingTenant = true;
        state.switchTenantError = null;
      })
      .addCase(switchTenantUser.fulfilled, (state, action) => {
        setAuthenticated(state, action.payload);
      })
      .addCase(switchTenantUser.rejected, (state, action) => {
        state.switchingTenant = false;
        state.switchTenantError = action.payload;
      })
      .addCase(logoutUser.fulfilled, (state) => {
        clearAuthentication(state);
        state.sessionExpired = false;
      })
      .addCase(refreshCurrentUser.fulfilled, (state, action) => {
        state.user = action.payload;
      });
  },
});

export const {
  setAccessToken,
  logout,
  sessionExpired,
  clearAuthError,
  clearTenantSelection,
  updateCurrentEmployee,
} = authSlice.actions;
export default authSlice.reducer;

export const selectCurrentUser = (state) => state.auth.user;
export const selectAuthStatus = (state) => state.auth.status;
export const selectIsAuthenticated = (state) => state.auth.status === 'authenticated';
export const selectSessionExpired = (state) => state.auth.sessionExpired;
export const selectTenantSelection = (state) => state.auth.tenantSelection;
export const selectIsHR = (state) => ['HR_ADMIN', 'SUPER_ADMIN'].includes(state.auth.user?.role);

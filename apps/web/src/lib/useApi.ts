import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from './api'

export interface ApiState<T> {
  data: T | null
  loading: boolean
  error: string | null
  reload: () => void
  setData: (updater: T | ((previous: T | null) => T | null)) => void
}

interface RequestState<T> {
  key: string | null
  data: T | null
  error: string | null
}

/**
 * Carrega dados de um endpoint da API. Passe `null` para não efectuar pedido.
 * Repete o pedido sempre que `path` muda ou `reload()` é invocado.
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const [tick, setTick] = useState(0)
  const [state, setState] = useState<RequestState<T>>({ key: null, data: null, error: null })
  const key = path === null ? null : `${tick}:${path}`

  useEffect(() => {
    if (path === null || key === null) return
    let active = true
    api<T>(path)
      .then((data) => {
        if (!active) return
        setState({ key, data, error: null })
      })
      .catch((err: unknown) => {
        if (!active) return
        if (err instanceof DOMException && err.name === 'AbortError') return
        const message = errorMessage(err, 'Não foi possível carregar os dados.')
        setState((previous) => ({
          key,
          data: previous.key === key ? previous.data : null,
          error: message,
        }))
      })
    return () => {
      active = false
    }
  }, [path, key])

  const reload = useCallback(() => setTick((value) => value + 1), [])
  const setData = useCallback((updater: T | ((previous: T | null) => T | null)) => {
    setState((previous) => ({
      ...previous,
      data: typeof updater === 'function' ? (updater as (value: T | null) => T | null)(previous.data) : updater,
    }))
  }, [])

  if (path === null) {
    return { data: null, loading: false, error: null, reload, setData }
  }
  const aligned = state.key === key
  return {
    data: state.data,
    loading: !aligned,
    error: aligned ? state.error : null,
    reload,
    setData,
  }
}

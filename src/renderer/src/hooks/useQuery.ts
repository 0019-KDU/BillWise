import { App } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api'

export interface QueryState<T> {
  data: T | undefined
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  setData: (data: T) => void
}

/** Load data from the main process and reload it when `deps` change. */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[]): QueryState<T> {
  const { message } = App.useApp()
  const [data, setData] = useState<T | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const seq = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++seq.current
    setLoading(true)
    try {
      const result = await fnRef.current()
      if (mine === seq.current) {
        setData(result)
        setError(null)
      }
    } catch (err) {
      if (mine === seq.current) {
        setError(errorMessage(err))
        message.error(errorMessage(err))
      }
    } finally {
      if (mine === seq.current) setLoading(false)
    }
  }, [message])

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { data, loading, error, reload, setData }
}

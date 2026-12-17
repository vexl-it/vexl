import {Array} from 'effect'
import {startProgressMessages} from './progressMessages'

describe('progress messages', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('changes every ten seconds and keeps the final message with elapsed time', () => {
    const update = jest.fn()
    const stop = startProgressMessages(Array.makeBy(10, String), update)
    expect(update).toHaveBeenLastCalledWith({activeIndex: 0})

    jest.advanceTimersByTime(9999)
    expect(update).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(1)
    expect(update).toHaveBeenLastCalledWith({activeIndex: 1})
    jest.advanceTimersByTime(79_999)
    expect(update).toHaveBeenLastCalledWith({activeIndex: 8})
    jest.advanceTimersByTime(1)
    expect(update).toHaveBeenLastCalledWith({activeIndex: 9, elapsed: '1:30'})
    jest.advanceTimersByTime(31_000)
    expect(update).toHaveBeenLastCalledWith({activeIndex: 9, elapsed: '2:01'})
    stop()
    expect(jest.getTimerCount()).toBe(0)
  })

  it('stops when the request ends before the first change', () => {
    const update = jest.fn()
    const stop = startProgressMessages(['first', 'last'], update)
    stop()
    jest.advanceTimersByTime(100_000)
    expect(update).toHaveBeenCalledTimes(1)
  })
})

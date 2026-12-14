/** @jest-environment jsdom */

import {act, renderHook} from '@testing-library/react';
import type {EncoreResponse} from '../../../search-encore';

jest.mock('react-intersection-observer', () => ({
  useInView: () => ({ref: jest.fn(), inView: false}),
}));
jest.mock('../../../sentry/report-chorus-error', () => ({
  reportChorusError: jest.fn(),
}));

import {useChartSearch} from '../useChartSearch';

function response(name: string): EncoreResponse {
  return {
    found: 1,
    out_of: 1,
    data: [{md5: name, name} as EncoreResponse['data'][number]],
  };
}

type Deferred = {
  resolve: (value: EncoreResponse) => void;
  reject: (error: unknown) => void;
};

function deferredSearch() {
  const calls = new Map<string, Deferred>();
  const search = jest.fn(
    (query: string) =>
      new Promise<EncoreResponse>((resolve, reject) => {
        calls.set(query, {resolve, reject});
      }),
  );
  return {search, calls};
}

function renderSearch(
  search: (query: string, page: number) => Promise<EncoreResponse>,
  initialQuery: string,
) {
  return renderHook(
    ({query}: {query: string}) =>
      useChartSearch({
        query,
        initialQuery,
        initialResults: response(`initial:${initialQuery}`),
        search,
        paginate: true,
      }),
    {initialProps: {query: initialQuery}},
  );
}

async function settleDebounce() {
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('does not search again for the query the server already answered', async () => {
  const {search} = deferredSearch();
  const {result} = renderSearch(search, 'metallica');

  await settleDebounce();

  expect(search).not.toHaveBeenCalled();
  expect(result.current.status).toBe('done');
  expect(result.current.results.data[0].md5).toBe('initial:metallica');
});

it('searches for what the user types after opening a deep link', async () => {
  const {search, calls} = deferredSearch();
  const {result, rerender} = renderSearch(search, 'metallica');

  rerender({query: 'slipknot'});
  expect(result.current.status).toBe('searching');
  await settleDebounce();
  expect(search).toHaveBeenCalledWith('slipknot', 1);

  await act(async () => calls.get('slipknot')!.resolve(response('slipknot')));
  expect(result.current.status).toBe('done');
  expect(result.current.resultsQuery).toBe('slipknot');
  expect(result.current.results.data[0].md5).toBe('slipknot');
});

it('drops an answer that arrives after the query changed', async () => {
  const {search, calls} = deferredSearch();
  const {result, rerender} = renderSearch(search, '');

  rerender({query: 'metal'});
  await settleDebounce();
  rerender({query: 'slipknot'});
  await settleDebounce();

  await act(async () => calls.get('slipknot')!.resolve(response('slipknot')));
  await act(async () => calls.get('metal')!.resolve(response('metal')));

  expect(result.current.resultsQuery).toBe('slipknot');
  expect(result.current.results.data[0].md5).toBe('slipknot');
});

it('reports a failed search and searches again on retry', async () => {
  const {search, calls} = deferredSearch();
  const {result, rerender} = renderSearch(search, '');

  rerender({query: 'duality'});
  await settleDebounce();
  await act(async () => calls.get('duality')!.reject(new Error('503')));
  expect(result.current.status).toBe('failed');

  act(() => result.current.retry());
  expect(result.current.status).toBe('searching');
  expect(search).toHaveBeenCalledTimes(2);
  await act(async () => calls.get('duality')!.resolve(response('duality')));
  expect(result.current.status).toBe('done');
});

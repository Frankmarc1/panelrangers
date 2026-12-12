import {
  CollectionReference,
  DocumentData,
  getDocs,
  limit,
  onSnapshot,
  Query,
  query,
  QuerySnapshot,
} from 'firebase/firestore';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { Spinner } from '../spinner/Spinner';

import style from './styles/index.module.css';

interface Props {
  qi: Query | CollectionReference;
  RowComponent: ({
    values,
    props,
  }: {
    values: any;
    props?: any;
  }) => JSX.Element;
  perPage?: number;
  headers: string[];
  rowProps?: any;
  dataFilter?: (value: any) => boolean;
  dataSorter?: (a: any, b: any) => number;
  emptyMessage?: string;
  disablePagination?: boolean;
  refreshTotalKey?: number;
}

export const FirebaseDataTable = (props: Props) => {
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const storageKeyRef = useRef('');
  const restoredScrollRef = useRef(0);
  const [perPage, setPerPage] = useState<number>(props.perPage || 25);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [stateReady, setStateReady] = useState(false);
  const [data, setData] = useState<any[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    storageKeyRef.current = `firebase-table:${window.location.pathname}:${props.headers.join('|')}`;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKeyRef.current) || '{}');
      if (Number(saved.perPage) > 0) setPerPage(Number(saved.perPage));
      if (Number(saved.page) > 0) setPage(Number(saved.page));
      if (Number(saved.scrollTop) >= 0) restoredScrollRef.current = Number(saved.scrollTop);
    } catch {
      // Un estado antiguo o incompleto no debe impedir cargar la tabla.
    }
    setStateReady(true);
  }, [props.headers]);

  useEffect(() => {
    if (!stateReady || !storageKeyRef.current) return;
    const currentScroll = scrollContainerRef.current?.scrollTop ?? restoredScrollRef.current;
    let previousState = {};
    try {
      previousState = JSON.parse(sessionStorage.getItem(storageKeyRef.current) || '{}');
    } catch {}
    sessionStorage.setItem(
      storageKeyRef.current,
      JSON.stringify({ ...previousState, page, perPage, scrollTop: currentScroll })
    );
  }, [page, perPage, stateReady]);

  const fecthData = useCallback((snap: QuerySnapshot<DocumentData>) => {
    const pageDocs = props.disablePagination
      ? snap.docs
      : snap.docs.slice((page - 1) * perPage, page * perPage);
    let data = pageDocs.map((doc) => ({
      __docId: doc.id,
      ...doc.data(),
    }));

    if (props.dataFilter) {
      data = data.filter(props.dataFilter);
    }

    if (props.dataSorter) {
      data = [...data].sort(props.dataSorter);
    }

    setData(data);
    if (props.disablePagination) {
      setTotal(data.length);
      setPage(1);
    }
    setLoading(false);
  }, [page, perPage, props.dataFilter, props.dataSorter, props.disablePagination]);

  useEffect(() => {
    if (!stateReady) return;
    setLoading(true);
    const unSubscribe = onSnapshot(
      props.disablePagination ? props.qi : query(props.qi, limit(perPage * page)),
      fecthData
    );

    return () => {
      unSubscribe();
    };
  }, [props.qi, perPage, page, fecthData, props.disablePagination, stateReady]);

  useEffect(() => {
    if (!stateReady || props.disablePagination) return;
    let current = true;
    getDocs(props.qi).then(snap => { if (current) setTotal(snap.size); }).catch(() => {
      // The live rows remain available if the separate count request fails.
    });
    return () => { current = false; };
  }, [props.qi, props.disablePagination, props.refreshTotalKey, stateReady]);

  useEffect(() => {
    const rows = tableRef.current?.querySelectorAll<HTMLTableRowElement>(
      ':scope > tbody > tr'
    );

    rows?.forEach((row) => {
      const rowIndex = Array.from(rows).indexOf(row);
      const rowData = data[rowIndex];
      row.dataset.rowId = String(rowData?.id || rowData?.__docId || rowIndex);
      const cells = Array.from(row.children).filter(
        (cell): cell is HTMLTableCellElement => cell instanceof HTMLTableCellElement
      );

      cells.forEach((cell, index) => {
        cell.dataset.label = props.headers[index] || '';
        const value = (cell.textContent || '').trim();
        const hasVisibleControl = Boolean(
          cell.querySelector('button, a, input, select, textarea, img, svg')
        );
        cell.dataset.empty = !hasVisibleControl && (value === '' || value === '-')
          ? 'true'
          : 'false';
        delete cell.dataset.lastVisible;
      });

      const visibleCells = cells.filter((cell) => cell.dataset.empty !== 'true');
      if (visibleCells.length) visibleCells[visibleCells.length - 1].dataset.lastVisible = 'true';
    });
  }, [data, props.headers]);

  useEffect(() => {
    if (loading || !scrollContainerRef.current || !storageKeyRef.current) return;
    const container = scrollContainerRef.current;
    let cancelled = false;
    let secondFrame = 0;

    let saved: { scrollTop?: number; selectedRow?: string } = {};
    try {
      saved = JSON.parse(sessionStorage.getItem(storageKeyRef.current) || '{}');
    } catch {}

    const restorePosition = () => {
      // A live update can replace the table with its spinner before this runs.
      if (cancelled || scrollContainerRef.current !== container) return;
      if (saved.selectedRow) {
        const rows = tableRef.current?.querySelectorAll<HTMLTableRowElement>('tbody > tr');
        const selectedRow = Array.from(rows || []).find(
          (row) => row.dataset.rowId === saved.selectedRow
        );
        if (selectedRow) {
          selectedRow.scrollIntoView({ block: 'center', inline: 'nearest' });
          return;
        }
      }
      container.scrollTop = Number(saved.scrollTop || restoredScrollRef.current || 0);
    };

    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(restorePosition);
    });
    const delayedRestore = window.setTimeout(restorePosition, 350);
    restoredScrollRef.current = 0;

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(delayedRestore);
    };
  }, [loading]);

  const nextPage = () => {
    restoredScrollRef.current = 0;
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    setPage((actualPage) => actualPage + 1);
  };

  const prevPage = () => {
    restoredScrollRef.current = 0;
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    setPage((actualPage) => actualPage - 1);
  };

  return (
    <div>
      {loading ? (
        <Spinner />
      ) : (
        <>
          <div
            ref={scrollContainerRef}
            onScroll={(event) => {
              if (!storageKeyRef.current) return;
              let previousState = {};
              try {
                previousState = JSON.parse(sessionStorage.getItem(storageKeyRef.current) || '{}');
              } catch {}
              sessionStorage.setItem(
                storageKeyRef.current,
                JSON.stringify({
                  ...previousState,
                  page,
                  perPage,
                  scrollTop: event.currentTarget.scrollTop,
                })
              );
            }}
            className={`w-full overflow-auto h-auto min-h-[20rem] md:min-h-[30rem] max-h-[70vh] ${style.scroll} mb-4 rounded-lg`}
          >
            <table
              ref={tableRef}
              onClick={(event) => {
                const row = (event.target as HTMLElement).closest<HTMLTableRowElement>('tbody > tr');
                if (!row?.dataset.rowId || !storageKeyRef.current) return;
                let previousState = {};
                try {
                  previousState = JSON.parse(sessionStorage.getItem(storageKeyRef.current) || '{}');
                } catch {}
                sessionStorage.setItem(
                  storageKeyRef.current,
                  JSON.stringify({ ...previousState, selectedRow: row.dataset.rowId })
                );
              }}
              className={`${style.responsiveTable} table h-full w-full table-compact`}
            >
              <thead>
                <tr>
                  {React.Children.toArray(
                    props.headers.map((header) => (
                      <th key={header} className={`${style.zindex} font-bold`}>{header}</th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody>
                {data.length === 0 ? (
                  <tr>
                    <td
                      colSpan={props.headers.length}
                      className='py-10 text-center text-sm text-gray-500'
                    >
                      {props.emptyMessage || 'No hay registros para mostrar.'}
                    </td>
                  </tr>
                ) : (
                  React.Children.toArray(
                    data.map((d) => (
                      <props.RowComponent
                        key={d.id || d.__docId}
                        values={d}
                        props={props.rowProps}
                      />
                    ))
                  )
                )}
              </tbody>
            </table>
          </div>

          {!props.disablePagination && <div className='flex flex-col gap-3 px-1 pb-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:px-3'>
            <div className='flex items-center justify-between sm:justify-start'>
              <p className='mr-2 whitespace-nowrap'>Número de filas</p>
              <select
                aria-label='Número de filas por página'
                className='select select-sm select-bordered'
                onChange={(e) => {
                  restoredScrollRef.current = 0;
                  setPerPage(parseInt(e.target.value));
                  setPage(1);
                }}
                value={perPage}
              >
                <option value='10'> 10 </option>
                <option value='25'> 25 </option>
                <option value='50'> 50 </option>
                <option value='100'> 100 </option>
              </select>
            </div>

            <p className='text-center text-sm sm:mr-3'>
              <span className='mr-2'>{page * perPage - (perPage - 1)}</span>
              <span className='mr-2'>-</span>
              <span className='mr-2'>{Math.min(page * perPage, total)}</span>
              <span className='mr-2'>de </span>
              <span>{total}</span>
            </p>

            <div className='btn-group justify-center'>
              <button
                className='btn btn-sm bg-white border-blue-200 text-slate-900 font-bold hover:bg-blue-500 hover:border-white'
                onClick={prevPage}
                disabled={page === 1}
              >
                «
              </button>
              <button className='btn btn-sm bg-white border-blue-200 text-slate-900 font-bold hover:bg-blue-500 hover:border-white'>
                {page}
              </button>
              <button
                className='btn btn-sm bg-white border-blue-200 text-slate-900 font-bold hover:bg-blue-500 hover:border-white'
                onClick={nextPage}
                disabled={page === Math.ceil(total / perPage)}
              >
                »
              </button>
            </div>
          </div>}
        </>
      )}
    </div>
  );
};

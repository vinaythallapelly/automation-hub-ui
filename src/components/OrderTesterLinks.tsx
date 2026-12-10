import React from 'react';
import { Link } from 'react-router-dom';
import { orderFilesPath, orderInspectorPath } from '../api/hacFileApi';
import { orderBreakdownPath } from '../api/orderBreakdownApi';
import { orderExportPath } from '../api/orderExportApi';
import { orderProcessPath } from '../api/hacConsignmentProcessApi';
import { returnProcessPath } from '../api/hacReturnProcessApi';
import { mwCancelPath } from '../api/commerceApi';
import { orderDocumentsPath } from '../api/orderDocumentsApi';
import { promoNotifyPath } from '../api/promoNotifyApi';

export const OrderTesterLinks: React.FC<{
    orderCode?: string;
    compact?: boolean;
}> = ({ orderCode, compact }) => {
    const code = (orderCode || '').trim();
    if (!code) {
        return null;
    }
    const linkClass = compact
        ? 'text-[11px] font-semibold text-primary hover:underline'
        : 'px-3 py-2 border text-xs font-semibold rounded-lg';
    return (
        <div className={`flex flex-wrap gap-2 ${compact ? 'items-center' : ''}`}>
            <Link to={mwCancelPath(code)} className={linkClass}>
                MW cancel
            </Link>
            <Link to={returnProcessPath(code)} className={linkClass}>
                Return process
            </Link>
            <Link to={orderProcessPath(code)} className={linkClass}>
                Order process
            </Link>
            <Link to={`/commerce/bcrs-tally`} className={linkClass}>
                BCRS tally
            </Link>
            <Link to={orderInspectorPath(code)} className={linkClass}>
                Inspect
            </Link>
            <Link to={orderBreakdownPath(code)} className={linkClass}>
                Breakdown
            </Link>
            <Link to={orderExportPath(code)} className={linkClass}>
                Excel
            </Link>
            <Link to={orderFilesPath(code, { auto: true })} className={linkClass}>
                Find XML / TXT / CDI
            </Link>
            <Link to={orderFilesPath(code, { kinds: 'xml', auto: true })} className={linkClass}>
                XML only
            </Link>
            <Link to={`/sap/emails?order=${encodeURIComponent(code)}`} className={linkClass}>
                Trigger emails
            </Link>
            <Link to={promoNotifyPath(code)} className={linkClass}>
                Promo emails
            </Link>
            <Link to={orderDocumentsPath(code)} className={linkClass}>
                Order documents
            </Link>
        </div>
    );
};

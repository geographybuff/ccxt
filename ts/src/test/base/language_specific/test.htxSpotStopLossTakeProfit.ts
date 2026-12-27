// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// pins https://github.com/ccxt/ccxt/issues/24539 on htx: an order that carries stop loss or take profit params
// is either placed as a trigger order, or refused before anything is sent, never placed without its protection

async function testHtxSpotStopLossTakeProfit () {
    const exchange = new ccxt.htx ({ 'apiKey': 'key', 'secret': 'secret' });
    exchange.setMarkets ([
        exchange.safeMarketStructure ({
            'id': 'btcusdt',
            'symbol': 'BTC/USDT',
            'base': 'BTC',
            'quote': 'USDT',
            'baseId': 'btc',
            'quoteId': 'usdt',
            'type': 'spot',
            'spot': true,
            'precision': { 'amount': 0.000001, 'price': 0.01 },
        }),
    ]);
    exchange.accounts = [ { 'id': '1', 'type': 'spot', 'code': undefined, 'info': {}} ];
    exchange.accountsById = exchange.indexBy (exchange.accounts, 'id');
    const sent = [];
    exchange.fetch = async (url, method, headers, body) => {
        sent.push (JSON.parse (body));
        return { 'status': 'ok', 'data': '1' };
    };
    const refused = [
        [ 'limit', { 'stopLossPrice': 95000, 'takeProfitPrice': 110000 }], // the params of the issue
        [ 'limit', { 'stopLoss': { 'triggerPrice': 95000 }}],
        [ 'limit', { 'takeProfit': { 'triggerPrice': 110000 }}],
        [ 'limit', { 'stopLoss': 95000 }], // a plain price instead of a dict
        [ 'limit', { 'takeProfit': '110000' }],
        [ 'market', { 'stopLoss': 95000 }],
        [ 'limit', { 'stopLossPrice': 0, 'takeProfitPrice': 0 }], // zero is a value, not a missing param
        [ 'limit', { 'stopLossPrice': 95000, 'triggerPrice': 95000 }],
        [ 'limit', { 'stopLossPrice': 95000, 'postOnly': true }],
        [ 'limit', { 'stopLossPrice': 95000, 'timeInForce': 'IOC' }],
        [ 'limit', { 'takeProfitPrice': 110000, 'timeInForce': 'PO' }],
        [ 'market', { 'stopLossPrice': 95000 }],
        [ 'market', { 'takeProfitPrice': 110000 }],
    ];
    for (let i = 0; i < refused.length; i++) {
        const [ type, params ] = refused[i];
        const label = type + ' ' + JSON.stringify (params);
        const isExpected = (error) => ((error instanceof ccxt.NotSupported) || (error instanceof ccxt.BadRequest)) && error.message.includes ('for spot markets');
        await assert.rejects (exchange.createOrder ('BTC/USDT', type, 'buy', 0.0002, 102900, params), isExpected, 'createOrder must refuse ' + label);
        const order = { 'symbol': 'BTC/USDT', 'type': type, 'side': 'buy', 'amount': 0.0002, 'price': 102900, 'params': params };
        await assert.rejects (exchange.createOrders ([ order ]), isExpected, 'createOrders must refuse ' + label);
        assert.strictEqual (sent.length, 0, 'nothing may be sent for ' + label);
    }
    // a zero price is refused as an invalid price
    const isInvalidOrder = (error) => (error instanceof ccxt.InvalidOrder);
    await assert.rejects (exchange.createOrder ('BTC/USDT', 'limit', 'sell', 0.0002, 94900, { 'stopLossPrice': 0 }), isInvalidOrder);
    await assert.rejects (exchange.createOrder ('BTC/USDT', 'limit', 'sell', 0.0002, 94900, { 'takeProfitPrice': 0 }), isInvalidOrder);
    assert.strictEqual (sent.length, 0);
    // side, price, params, expected operator: https://docs.ccxt.com/#/?id=stop-loss-orders and #/?id=take-profit-orders
    const placed = [
        [ 'sell', 94900, { 'stopLossPrice': 95000 }, 'sell-stop-limit', '95000', 'lte' ],
        [ 'buy', 110100, { 'stopLossPrice': 110000 }, 'buy-stop-limit', '110000', 'gte' ],
        [ 'sell', 109900, { 'takeProfitPrice': 110000 }, 'sell-stop-limit', '110000', 'gte' ],
        [ 'buy', 95100, { 'takeProfitPrice': 95000 }, 'buy-stop-limit', '95000', 'lte' ],
        [ 'sell', 94900, { 'stopLossPrice': 95000, 'timeInForce': 'FOK' }, 'sell-stop-limit-fok', '95000', 'lte' ],
        [ 'sell', 94900, { 'triggerPrice': 95000 }, 'sell-stop-limit', '95000', 'lte' ],
        [ 'buy', 102900, { 'stopLossPrice': undefined, 'takeProfit': undefined }, 'buy-limit', undefined, undefined ], // undefined values count as absent
    ];
    for (let i = 0; i < placed.length; i++) {
        const [ side, price, params, type, stopPrice, operator ] = placed[i];
        await exchange.createOrder ('BTC/USDT', 'limit', side, 0.0002, price, params);
        assert.strictEqual (sent.length, i + 1);
        const request = exchange.omit (sent[i], [ 'client-order-id', 'account-id' ]);
        const expected = { 'symbol': 'btcusdt', 'type': type, 'amount': '0.0002', 'price': price.toString () };
        if (stopPrice !== undefined) {
            expected['stop-price'] = stopPrice;
            expected['operator'] = operator;
        }
        assert.deepStrictEqual (request, expected);
    }
}

export default testHtxSpotStopLossTakeProfit;

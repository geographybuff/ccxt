// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// pins https://github.com/ccxt/ccxt/issues/24539 on htx: the spot endpoint ignores stop loss and take profit params,
// so an order that carries them must be refused before anything is sent, not placed without its protection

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
        { 'stopLossPrice': 95000, 'takeProfitPrice': 110000 }, // the params of the issue
        { 'stopLossPrice': 95000 },
        { 'takeProfitPrice': 110000 },
        { 'stopLoss': { 'triggerPrice': 95000 }},
        { 'takeProfit': { 'triggerPrice': 110000 }},
    ];
    for (let i = 0; i < refused.length; i++) {
        const params = refused[i];
        const label = JSON.stringify (params);
        const isExpected = (error) => (error instanceof ccxt.NotSupported) && error.message.includes ('for spot markets');
        await assert.rejects (exchange.createOrder ('BTC/USDT', 'limit', 'buy', 0.0002, 102900, params), isExpected, 'createOrder must refuse ' + label);
        const order = { 'symbol': 'BTC/USDT', 'type': 'limit', 'side': 'buy', 'amount': 0.0002, 'price': 102900, 'params': params };
        await assert.rejects (exchange.createOrders ([ order ]), isExpected, 'createOrders must refuse ' + label);
        assert.strictEqual (sent.length, 0, 'nothing may be sent for ' + label);
    }
    // plain and triggerPrice orders keep working, undefined values count as absent
    await exchange.createOrder ('BTC/USDT', 'limit', 'buy', 0.0002, 102900, { 'stopLossPrice': undefined, 'takeProfit': undefined });
    await exchange.createOrder ('BTC/USDT', 'limit', 'sell', 0.0002, 94900, { 'triggerPrice': 95000 });
    assert.strictEqual (sent.length, 2);
    assert.strictEqual (sent[0]['type'], 'buy-limit');
    assert.strictEqual (sent[1]['type'], 'sell-stop-limit');
    assert.strictEqual (sent[1]['stop-price'], '95000');
    assert.strictEqual (sent[1]['operator'], 'lte');
}

export default testHtxSpotStopLossTakeProfit;


import { getPremiacoes } from './src/app/monitor/actions/data-actions';

async function test() {
    try {
        console.log('Fetching premiacoes...');
        const data = await getPremiacoes({});
        console.log('Metadata:', data.metadata);
        console.log('Stats:', data.estatisticas);
        console.log('Coroas Count:', data.premiacoes?.coroas?.length);
        console.log('Trofeus Count:', data.premiacoes?.trofeus?.length);
        console.log('Medalhas Count:', data.premiacoes?.medalhas?.length);
        if (data.premiacoes?.coroas?.length > 0) console.log('First Coroa:', data.premiacoes.coroas[0]);
        if (data.premiacoes?.trofeus?.length > 0) console.log('First Trofeu:', data.premiacoes.trofeus[0]);
    } catch (error) {
        console.error('Error:', error);
    }
}

test();

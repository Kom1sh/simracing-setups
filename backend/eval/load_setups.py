"""Локальный замер чтения списка сетапов. Запускать только на тестовой БД."""
import asyncio, time, statistics, secrets, httpx

async def run():
    async with httpx.AsyncClient(base_url='http://127.0.0.1:8000') as client:
        login = {'name':'Load', 'email':secrets.token_hex(8)+'@example.com','password':secrets.token_urlsafe()}
        (await client.post('/api/v2/auth/register',json=login)).raise_for_status()
        setup = dict(name='Training',car_id='nascar-next-gen-chevrolet-camaro',track_id='daytona',data={'setup':{'arbFrontArm':'P2'}})
        (await client.post('/api/v2/setups',json=setup)).raise_for_status()
        times=[]
        async def worker():
            for _ in range(50):
                start=time.perf_counter()
                response=await client.get('/api/v2/setups')
                assert response.status_code==200 and response.json()['setups'][0]['data']==setup['data']
                times.append(1000*(time.perf_counter()-start))
        start=time.perf_counter()
        await asyncio.gather(*(worker() for _ in range(10)))
        print('requests',len(times),'RPS',round(len(times)/(time.perf_counter()-start),1),'median',round(statistics.median(times),1),'p95',round(sorted(times)[474],1),'max',round(max(times),1))
asyncio.run(run())

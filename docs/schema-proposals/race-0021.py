# Isolated local PostgreSQL 18 race tests for SalonOS booking RPCs (migrations 0000-0021). Not Staging/Production.
# Run: start a local PostgreSQL (socket /tmp/pgsock, db "salon"), apply the bootstrap of check-0020.mjs and
# drizzle/migrations 0000-0021 in order, then: python3 docs/schema-proposals/race-0021.py (needs psycopg).
import psycopg, threading, json, uuid
DSN="host=/tmp/pgsock user=postgres dbname=salon client_encoding=utf8"
S="a0000000-0000-0000-0000-000000000001"
SP=[f"d0000000-0000-0000-0000-00000000000{i}" for i in range(1,5)]
SV="c0000000-0000-0000-0000-000000000001"
DAY="2027-03-10"
def item(sp,start,dur=45,clean=10,sv=SV): return {"service_id":sv,"specialist_id":sp,"start_min":start,"end_min":start+dur,"busy_end_min":start+dur+clean,"price":1000}
def race(payloads, day=DAY):
    bar=threading.Barrier(len(payloads)); out=[None]*len(payloads)
    def run(i,items):
        with psycopg.connect(DSN, autocommit=True) as c:
            c.execute("set role service_role")
            bar.wait()
            try: out[i]=("ok",c.execute("select public.create_booking(%s,%s,'تست','09120000000',%s::jsonb)",(S,day,json.dumps(items))).fetchone()[0])
            except Exception as e: out[i]=("err",getattr(e,"sqlstate",None) or str(e)[:60])
    ts=[threading.Thread(target=run,args=(i,p)) for i,p in enumerate(payloads)]
    [t.start() for t in ts]; [t.join() for t in ts]; return out
su=psycopg.connect(DSN, autocommit=True)
def q(sql,*a): return su.execute(sql,a).fetchall()
def reset(): su.execute("delete from booking_items; delete from bookings; delete from salon_hours; update salons set operating_hours_enabled=false")
res=[]
def check(name, cond, detail): res.append((name,"PASS" if cond else "FAIL",detail)); 
def summ(o): ok=sum(1 for r in o if r[0]=="ok"); return ok, sorted(set(r[1] for r in o if r[0]=="err"))

reset(); o=race([[item(SP[0],600)]]*30); ok,errs=summ(o)
orph=q("select count(*) from bookings b where not exists(select 1 from booking_items i where i.booking_id=b.id)")[0][0]
check("T1 30 هم‌زمان، یک متخصص، یک زمان", ok==1 and errs==["23P01"] and orph==0, f"موفق={ok}، خطاها={errs}، رزرو یتیم={orph}")

reset(); o=race([[item(SP[0],600+k)] for k in range(0,55,5)]); ok,errs=summ(o)
check("T2 ۱۱ شروع همپوشان (۶۰۰..۶۵۰) در بازهٔ busy", ok==1 and errs==["23P01"], f"موفق={ok}، خطاها={errs}")

reset(); o=race([[item(SP[0],600)],[item(SP[0],655)]]); ok,errs=summ(o)
check("T3 شروع دقیقاً در busy_end (۶۵۵)", ok==2, f"موفق={ok}")
reset(); o=race([[item(SP[0],600)],[item(SP[0],654)]]); ok,errs=summ(o)
check("T3b شروع یک دقیقه قبل از busy_end (۶۵۴)", ok==1, f"موفق={ok}، خطاها={errs}")

reset(); o=race([[item(SP[i],600)] for i in range(4)]); ok,errs=summ(o)
check("T4 چهار متخصص، همان زمان", ok==4, f"موفق={ok}")

reset(); multi=[item(SP[0],600),item(SP[1],660)]; o=race([multi,[item(SP[1],680)]]*5); ok,errs=summ(o)
orph=q("select count(*) from bookings b where not exists(select 1 from booking_items i where i.booking_id=b.id)")[0][0]
part=q("select count(*) from bookings b where (select count(*) from booking_items i where i.booking_id=b.id)<>jsonb_array_length('[]'::jsonb)+ (case when b.total=2000 then 2 else 1 end)")[0][0]
check("T5 رزرو چندخدمتی (۲ متخصص) در رقابت با رزرو تکی روی متخصص دوم", ok==1 and orph==0 and part==0, f"موفق={ok}، یتیم={orph}، رزرو ناقص={part}")

reset(); a=race([[item(SP[0],600)]]); code=a[0][1]
su.execute("update booking_items set is_active=false where booking_id=(select id from bookings where code=%s)",(code,))
o=race([[item(SP[0],600)]]*5); ok,errs=summ(o)
check("T6 لغو نوبت، آزادشدن زمان و رقابت ۵ درخواست", ok==1, f"موفق={ok}")

reset(); su.execute("update salons set operating_hours_enabled=true"); su.execute(f"insert into salon_hours(salon_id,weekday,start_min,end_min) select '{S}', extract(dow from date '{DAY}')::smallint, 540, 1200")
o=race([[item(SP[0],1155)]]); # end 1200, busy_end 1210 > close 1200
check("T7 BK-02: پایان خدمت=بسته‌شدن ولی cleanup بعد از آن رد شود", o[0][0]=="err" and o[0][1]=="23514", f"نتیجه={o[0]}")
o=race([[item(SP[1],1156)]])
check("T7b پایان خدمت ۱ دقیقه بعد از بسته‌شدن", o[0][0]=="err", f"نتیجه={o[0]}")

reset(); st=str(uuid.uuid4())
line=q("select line_id from services where id=%s",SV)[0][0]
su.execute("insert into stations(id,salon_id,line_id,name) values(%s,%s,%s,'صندلی ۱')",(st,S,line))
su.execute("update specialist_services set station_id=%s where service_id=%s",(st,SV))
o=race([[item(SP[i],600)] for i in range(4)]); ok,_=summ(o)
n_st=q("select count(*) from booking_items where station_id=%s and is_active",st)[0][0]
check("T8 BK-01 ظرفیت ۱: دو متخصصِ روی یک صندلی (+۲ متخصص بدون صندلی) هم‌زمان", ok==3 and n_st==1 and q("select count(*) from booking_items where station_id=%s",st)[0][0]==1, f"موفق={ok}")

reset(); su.execute("update specialist_services set station_id=null"); o=race([[item(SP[0],600)],[item(SP[1],600)]]); ok,_=summ(o)
check("T9 مهمان (فقط تلفن، بدون احراز هویت) عمداً مسدود نمی‌شود", ok==2, f"موفق={ok}")

reset(); o=race([[item(SP[0],600, dur=45, clean=10)|{"busy_end_min":600}]]); 
check("T10 RPC به busy_end ارسالی اعتماد می‌کند (busy_end<end)", o[0][0]=="err", f"نتیجه={o[0]}")
o=race([[{**item(SP[0],700),"price":1}]])
check("T11 BK-04 (پذیرفته‌شده): RPC فقط service_role است و قیمت ارسالی سرور را می‌پذیرد", o[0][0]=="ok", f"نتیجه={o[0]} → فقط سرور با service_role مجاز است")

# ---- 0021 additions: BK-01 capacity > 1, release on cancel, atomic multi-item; BK-03 signed-in customer ----
reset(); su.execute("update stations set capacity=2 where id=%s",(st,)); su.execute("update specialist_services set station_id=%s where service_id=%s",(st,SV))
o=race([[item(SP[i],600)] for i in range(4)]); ok,errs=summ(o)
n_st=q("select count(*) from booking_items where station_id=%s and is_active",st)[0][0]
check("T8b ظرفیت ۲: هر دو متخصصِ صندلی مشترک پذیرفته می‌شوند", ok==4 and n_st==2, f"موفق={ok} خطاها={errs}")
su.execute("update stations set capacity=1 where id=%s",(st,)); reset()
o=race([[item(SP[0],600)]]); su.execute("update booking_items set is_active=false")
o=race([[item(SP[1],600)]]*1); ok,_=summ(o)
o2=race([[item(SP[0],600)]]); ok2,_=summ(o2)
check("T8c لغو صندلی را آزاد می‌کند؛ بعد از پرشدن دوباره، نفر بعدی رد می‌شود", ok==1 and ok2==0, f"موفق={ok}")
reset(); su.execute("update stations set capacity=1 where id=%s",(st,))
o=race([[item(SP[0],600),item(SP[1],600)]]); 
nb=q("select count(*) from bookings")[0][0]
check("T8d رزرو چندخدمتی که خودش ظرفیت را می‌شکند کامل برمی‌گردد", o[0][0]=="err" and nb==0, f"نتیجه={o[0]} رزروها={nb}")
reset(); o=race([[item(SP[0],600)],[item(SP[1],655)]]); ok,_=summ(o)
check("T8e شروع دقیقاً در busy_end آیتم قبلی روی همان صندلی مجاز است", ok==2, f"موفق={ok}")
su.execute("update specialist_services set station_id=null")
U=str(uuid.uuid4()); su.execute("insert into auth.users(id,email) values(%s,'c@t.local')",(U,))
su.execute("insert into profiles(user_id,full_name,phone) values(%s,'مشتری تست','09121112233')",(U,))
def crace(payloads, day=DAY):
    bar=threading.Barrier(len(payloads)); out=[None]*len(payloads)
    def run(i,items):
        with psycopg.connect(DSN, autocommit=True) as c:
            c.execute("set role service_role"); bar.wait()
            try: out[i]=("ok",c.execute("select public.create_customer_booking(%s,%s,%s,%s::jsonb)",(S,day,U,json.dumps(items))).fetchone()[0])
            except Exception as e: out[i]=("err",getattr(e,"sqlstate",None) or str(e)[:60])
    ts=[threading.Thread(target=run,args=(i,p)) for i,p in enumerate(payloads)]
    [t.start() for t in ts]; [t.join() for t in ts]; return out
reset(); o=crace([[item(SP[i],600+i*10)] for i in range(4)]); ok,errs=summ(o)
check("T12 BK-03: یک مشتری حساب‌دار، ۴ رزرو هم‌پوشان هم‌زمان روی ۴ متخصص → فقط یکی", ok==1 and errs==["23P01"], f"موفق={ok} خطاها={errs}")
w=q("select specialist_id::text,end_min from booking_items where is_active")[0]; other=[x for x in SP if x!=w[0]][0]
o=crace([[item(other,w[1])]]); 
check("T12b شروع دقیقاً در پایان خدمت قبلی مشتری (cleanup مال متخصص است) مجاز است", o[0][0]=="ok", f"نتیجه={o[0]}")
su.execute("update booking_items set is_active=false"); o=crace([[item(SP[2],600)]])
check("T12c رزرو لغوشده مانع رزرو جدید مشتری نیست", o[0][0]=="ok", f"نتیجه={o[0]}")
o=crace([[item(SP[3],600)]],day="2027-03-11")
check("T12d روز دیگر مستقل است", o[0][0]=="ok", f"نتیجه={o[0]}")
print(json.dumps(res,ensure_ascii=False,indent=0))
